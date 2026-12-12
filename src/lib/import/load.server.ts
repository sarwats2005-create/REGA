import 'server-only';
import type { AdminContext } from '@/lib/auth/guards';
import type { PlanTotals } from './plan';
import type { ImportResult } from './types';

// Server-only reads for the import screens (not server actions: they take the checked admin context).

type Db = AdminContext['supabase'];

const PAGE = 1000;

export function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  return Boolean(error && (error.code === 'PGRST205' || error.code === '42P01' || error.message?.includes('import_batches')));
}

export async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(`import: ${error.message}`);
    all.push(...(data ?? []));
    if ((data ?? []).length < PAGE) return all;
  }
}

/** The result screen: what was added, what was not (with reasons) and what still needs doing. */
export async function loadImportResult(supabase: Db, batchId: string): Promise<ImportResult | null> {
  const { data: batch } = await supabase.from('import_batches').select('id, totals').eq('id', batchId).maybeSingle();
  if (!batch) return null;
  const totals = batch.totals as Partial<PlanTotals>;
  const rows = await readAll((from, to) =>
    supabase
      .from('import_rows')
      .select('row_no, status, error, parent_phone, parent_name, full_name, gender, grade, address_note, lat, lng, route_id, parent_id')
      .eq('batch_id', batchId)
      .order('row_no')
      .range(from, to),
  );
  const done = rows.filter((r) => r.status === 'done');
  const pending = rows.filter((r) => r.status === 'pending').length;
  const toAdd = Number(totals.students ?? 0);
  const doneParents = new Set(done.map((r) => r.parent_id));
  const parentsNew = Math.min(Number(totals.parentsNew ?? 0), doneParents.size);
  return {
    batchId,
    finished: pending === 0,
    added: done.length,
    skipped: rows.filter((r) => r.status === 'skipped').length,
    toAdd,
    handled: Math.max(0, toAdd - pending),
    parentsNew,
    parentsReused: Math.max(0, doneParents.size - parentsNew),
    noHome: done.filter((r) => r.lat === null).length,
    noRoute: done.filter((r) => r.route_id === null).length,
    notAdded: rows
      .filter((r) => r.status === 'failed')
      .map((r) => ({
        rowNo: r.row_no,
        problem: r.error ?? 'generic',
        parentPhone: r.parent_phone ?? '',
        parentName: r.parent_name,
        fullName: r.full_name,
        gender: r.gender ?? '',
        grade: r.grade,
        addressNote: r.address_note,
        lat: r.lat,
        lng: r.lng,
      })),
  };
}

/** Is the import ready on this database (migration 0017 applied)? */
export async function importReady(supabase: Db): Promise<boolean> {
  // Not a HEAD request: a missing table must come back with its error code.
  const { error } = await supabase.from('import_batches').select('id').limit(1);
  return !isMissingTable(error);
}

/** A file that was started but not finished (the page was closed): the start screen offers "Continue". */
export async function unfinishedImport(supabase: Db): Promise<{ batchId: string; handled: number; toAdd: number } | null> {
  const { data } = await supabase
    .from('import_batches')
    .select('id, totals')
    .neq('status', 'done')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const { count } = await supabase
    .from('import_rows')
    .select('row_no', { count: 'exact', head: true })
    .eq('batch_id', data.id)
    .eq('status', 'pending');
  const toAdd = Number((data.totals as Partial<PlanTotals>).students ?? 0);
  if (!count) return null;
  return { batchId: data.id, handled: Math.max(0, toAdd - count), toAdd };
}
