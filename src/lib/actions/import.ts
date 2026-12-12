'use server';

import { createHash } from 'node:crypto';
import { z } from 'zod';
import { ensureParentAccount } from '@/lib/accounts';
import { getAdminContext, type AdminContext } from '@/lib/auth/guards';
import { fail, ok, type ActionResult } from '@/lib/actions/result';
import { parseCsv } from '@/lib/import/csv';
import { planImport, routeKey, studentKey, type ExistingData, type PlannedRow, type PlanTotals } from '@/lib/import/plan';
import { toE164 } from '@/lib/phone';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { isMissingTable, readAll } from '@/lib/import/load.server';
import type { ImportCheck, ImportProgress, ImportRowView } from '@/lib/import/types';
import { GENDERS, type ImportRowStatus } from '@/types/database';

// School admin: import parents and students from a CSV file (Phase D).
// The server always reads and checks the file itself; it never trusts a plan sent by the page.
// Parent logins are made here (service key, after getAdminContext); students are added by
// admin_import_chunk with the admin's own login, so RLS keeps everything inside their school.

const CHUNK = 50;
const PARENTS_AT_ONCE = 5;

function hashText(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

const FileText = z.string().max(1_100_000);
const BatchId = z.guid();

function view(row: PlannedRow): ImportRowView {
  return {
    rowNo: row.rowNo,
    problem: row.status === 'duplicate' ? 'duplicate' : (row.error ?? 'generic'),
    parentPhone: row.parentPhone ?? '',
    parentName: row.parentName,
    fullName: row.fullName,
    gender: row.genderText,
    grade: row.grade,
    addressNote: row.addressNote,
    lat: row.lat,
    lng: row.lng,
  };
}

/** Everything the check needs to know about this school (and which phones belong to other schools). */
async function loadExisting(ctx: AdminContext, phones: string[]): Promise<ExistingData> {
  const existing: ExistingData = { parentsByPhone: new Map(), studentKeys: new Set(), routes: new Map() };

  // Other schools are invisible to the admin, so a number taken elsewhere is looked up with the
  // service key. Only "same school or not" leaves this function, never the other school.
  const service = createAdminSupabase();
  for (let i = 0; i < phones.length; i += 150) {
    const { data, error } = await service
      .from('profiles')
      .select('id, phone, school_id, full_name')
      .eq('role', 'parent')
      .in('phone', phones.slice(i, i + 150));
    if (error) throw new Error(`import: parents ${error.message}`);
    for (const p of data ?? []) {
      if (!p.phone) continue;
      const sameSchool = p.school_id === ctx.schoolId;
      existing.parentsByPhone.set(p.phone, { name: sameSchool ? (p.full_name ?? '') : '', sameSchool });
    }
  }

  // Every child of this school with its (one) parent's name: the owner's duplicate rule is
  // name + grade + gender + parent name. An old child with no gender yet matches both.
  const [links, students, parents] = await Promise.all([
    readAll((from, to) => ctx.supabase.from('parent_links').select('parent_id, student_id').range(from, to)),
    readAll((from, to) => ctx.supabase.from('students').select('id, full_name, grade, gender').range(from, to)),
    readAll((from, to) => ctx.supabase.from('profiles').select('id, full_name').eq('role', 'parent').range(from, to)),
  ]);
  const parentNameById = new Map(parents.map((p) => [p.id, p.full_name]));
  const parentNameOf = new Map(links.map((l) => [l.student_id, parentNameById.get(l.parent_id) ?? '']));
  for (const s of students) {
    const parentName = parentNameOf.get(s.id) ?? '';
    for (const gender of s.gender ? [s.gender] : GENDERS) existing.studentKeys.add(studentKey(s.full_name, s.grade, gender, parentName));
  }

  const { data: routes, error } = await ctx.supabase.from('routes').select('id, name').eq('active', true);
  if (error) throw new Error(`import: routes ${error.message}`);
  for (const r of routes ?? []) existing.routes.set(routeKey(r.name), r.id);
  return existing;
}

async function makePlan(ctx: AdminContext, text: string) {
  const parsed = parseCsv(text);
  if (!parsed.ok) return parsed;
  const phones = [...new Set(parsed.rows.map((r) => toE164(r.parent_phone)).filter((p): p is string => Boolean(p)))];
  const existing = await loadExisting(ctx, phones);
  return { ok: true as const, plan: planImport(parsed.rows, existing) };
}

async function findBatch(ctx: AdminContext, hash: string): Promise<ActionResult<string | null>> {
  const { data, error } = await ctx.supabase.from('import_batches').select('id').eq('file_hash', hash).maybeSingle();
  if (isMissingTable(error)) return fail('importNotReady');
  if (error) return fail('generic');
  return ok(data?.id ?? null);
}

/** Step 2: reads and checks the file. Saves nothing. */
export async function checkImport(rawText: string): Promise<ActionResult<ImportCheck>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const text = FileText.safeParse(rawText);
  if (!text.success) return fail('csvTooBig');

  const found = await findBatch(ctx, hashText(text.data));
  if (!found.ok) return found;
  if (found.data) return ok({ kind: 'already', batchId: found.data });

  const result = await makePlan(ctx, text.data);
  if (!result.ok) return fail(result.error);
  const { plan } = result;
  return ok({
    kind: 'plan',
    totals: plan.totals,
    problems: plan.rows.filter((r) => r.status === 'problem').map(view),
    duplicates: plan.rows.filter((r) => r.status === 'duplicate').map(view),
  });
}

/** "Add N students": saves the file as a batch (rows waiting to be added). Same file again = same batch. */
export async function startImport(rawText: string): Promise<ActionResult<{ batchId: string }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const text = FileText.safeParse(rawText);
  if (!text.success) return fail('csvTooBig');
  const hash = hashText(text.data);

  const found = await findBatch(ctx, hash);
  if (!found.ok) return found;
  if (found.data) return ok({ batchId: found.data });

  const result = await makePlan(ctx, text.data);
  if (!result.ok) return fail(result.error);
  const { plan } = result;
  if (plan.totals.students === 0) return fail('importNothing');

  const { data: batch, error } = await ctx.supabase.from('import_batches').insert({ file_hash: hash, totals: plan.totals }).select('id').single();
  if (error) {
    // A double click: the other click made the batch a moment ago.
    if (error.code === '23505') {
      const again = await findBatch(ctx, hash);
      if (again.ok && again.data) return ok({ batchId: again.data });
    }
    if (isMissingTable(error)) return fail('importNotReady');
    return fail('generic');
  }

  const rows = plan.rows.map((r) => ({
    batch_id: batch.id,
    row_no: r.rowNo,
    parent_phone: r.parentPhone,
    parent_name: r.parentName.slice(0, 120),
    full_name: r.fullName.slice(0, 120),
    gender: r.gender,
    grade: r.grade.slice(0, 20),
    address_note: r.addressNote.slice(0, 300),
    lat: r.lat,
    lng: r.lng,
    route_id: r.routeId,
    status: (r.status === 'add' ? 'pending' : r.status === 'duplicate' ? 'skipped' : 'failed') as ImportRowStatus,
    error: r.status === 'add' ? null : r.status === 'duplicate' ? 'duplicate' : r.error,
  }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error: rowsError } = await ctx.supabase.from('import_rows').insert(rows.slice(i, i + 500));
    if (rowsError) {
      // Leave nothing half-saved: the file can simply be chosen again.
      await ctx.supabase.from('import_batches').delete().eq('id', batch.id);
      return fail('generic');
    }
  }
  return ok({ batchId: batch.id });
}

async function progress(ctx: AdminContext, batchId: string): Promise<ImportProgress | null> {
  const { data: batch } = await ctx.supabase.from('import_batches').select('id, totals').eq('id', batchId).maybeSingle();
  if (!batch) return null;
  const toAdd = Number((batch.totals as Partial<PlanTotals>).students ?? 0);
  const { count } = await ctx.supabase
    .from('import_rows')
    .select('row_no', { count: 'exact', head: true })
    .eq('batch_id', batchId)
    .eq('status', 'pending');
  const pending = count ?? 0;
  return { batchId, handled: Math.max(0, toAdd - pending), toAdd, finished: pending === 0 };
}

async function runWithLimit<T>(items: T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++] as T;
      await work(item);
    }
  });
  await Promise.all(workers);
}

/** Adds the next 50 waiting rows. The page calls it again until finished; a reload simply goes on. */
export async function runImportChunk(rawBatchId: string): Promise<ActionResult<ImportProgress>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const id = BatchId.safeParse(rawBatchId);
  if (!id.success) return fail('notAllowed');
  const batchId = id.data;

  const { data: rows, error } = await ctx.supabase
    .from('import_rows')
    .select('row_no, parent_phone, parent_name')
    .eq('batch_id', batchId)
    .eq('status', 'pending')
    .order('row_no')
    .limit(CHUNK);
  if (isMissingTable(error)) return fail('importNotReady');
  if (error) return fail('generic');

  if ((rows ?? []).length > 0) {
    // 1. Parent logins first (find or create), one per phone number.
    const names = new Map<string, string>();
    for (const r of rows ?? []) if (r.parent_phone && !names.has(r.parent_phone)) names.set(r.parent_phone, r.parent_name);
    const parentIds = new Map<string, string>();
    const parentErrors = new Map<string, string>();
    await runWithLimit([...names.entries()], PARENTS_AT_ONCE, async ([phone, name]) => {
      const result = await ensureParentAccount({ schoolId: ctx.schoolId, fullName: name, phone });
      if (result.ok) parentIds.set(phone, result.value.id);
      else parentErrors.set(phone, result.error);
    });

    // 2. Rows whose parent could not be made: not added, with the reason.
    const failedRows = (rows ?? []).filter((r) => !r.parent_phone || parentErrors.has(r.parent_phone));
    for (const r of failedRows) {
      await ctx.supabase
        .from('import_rows')
        .update({ status: 'failed', error: (r.parent_phone && parentErrors.get(r.parent_phone)) || 'generic' })
        .eq('batch_id', batchId)
        .eq('row_no', r.row_no)
        .eq('status', 'pending');
    }

    // 3. Students + links + route stops, in one transaction, with the admin's own login.
    const items = (rows ?? [])
      .filter((r) => r.parent_phone && parentIds.has(r.parent_phone))
      .map((r) => ({ row_no: r.row_no, parent_id: parentIds.get(r.parent_phone as string) as string }));
    if (items.length > 0) {
      const { error: chunkError } = await ctx.supabase.rpc('admin_import_chunk', { p_batch_id: batchId, p_rows: items });
      if (chunkError) return fail(chunkError.code === '42501' ? 'notAllowed' : 'generic');
    } else {
      await ctx.supabase.from('import_batches').update({ status: 'done' }).eq('id', batchId);
    }
  }

  const now = await progress(ctx, batchId);
  if (!now) return fail('notAllowed');
  if (now.finished) await ctx.supabase.from('import_batches').update({ status: 'done' }).eq('id', batchId);
  return ok(now);
}
