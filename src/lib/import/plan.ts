// Checks every row of an import file BEFORE anything is saved. Pure: the server passes in what
// already exists (parents, children, routes), so this is tested without a database.
import { normalizeDigits, toE164 } from '@/lib/phone';
import type { CsvRecord } from './csv';

/** What the check found for one row. Only "add" rows are saved. */
export type RowError = 'phoneInvalid' | 'phoneTaken' | 'nameMissing' | 'parentNameMissing' | 'homeInvalid' | 'routeUnknown' | 'tooLong' | 'review';

export type PlannedRow = {
  rowNo: number;
  /** add = will be saved; duplicate = this child is already there (skipped); problem = not saved. */
  status: 'add' | 'duplicate' | 'problem';
  error: RowError | null;
  parentPhone: string | null;
  parentName: string;
  fullName: string;
  grade: string;
  addressNote: string;
  lat: number | null;
  lng: number | null;
  routeId: string | null;
  /** True when this phone is already a parent of this school (no new login is made). */
  parentExists: boolean;
};

export type PlanTotals = {
  rows: number;
  students: number;
  parentsNew: number;
  parentsReused: number;
  /** Parents with 2 or more children in the "add" rows. */
  multiChildParents: number;
  duplicates: number;
  problems: number;
  noHome: number;
  noRoute: number;
};

export type ImportPlan = { rows: PlannedRow[]; totals: PlanTotals };

export type ExistingData = {
  /** Parents by E.164 phone. sameSchool false = a parent of another school (never reused). */
  parentsByPhone: Map<string, { name: string; sameSchool: boolean }>;
  /** studentKey(phone, name) of every child already linked to that parent in this school. */
  studentKeys: Set<string>;
  /** Active routes of this school by routeKey(name). */
  routes: Map<string, string>;
};

/** Names compared without case and extra spaces. */
export function nameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function studentKey(phone: string, name: string): string {
  return `${phone}|${nameKey(name)}`;
}

export const routeKey = nameKey;

function readNumber(value: string): number | null {
  const cleaned = normalizeDigits(value).trim().replace('٫', '.');
  if (cleaned === '') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : Number.NaN;
}

const LIMITS = { parentName: 120, fullName: 120, grade: 20, addressNote: 300 } as const;

export function planImport(records: CsvRecord[], existing: ExistingData): ImportPlan {
  const rows: PlannedRow[] = records.map((r) => {
    const phone = toE164(r.parent_phone);
    const lat = readNumber(r.home_lat);
    const lng = readNumber(r.home_lng);
    const parent = phone ? existing.parentsByPhone.get(phone) : undefined;
    const routeId = r.route_name ? (existing.routes.get(routeKey(r.route_name)) ?? null) : null;

    let error: RowError | null = null;
    if (!phone) error = 'phoneInvalid';
    else if (parent && !parent.sameSchool) error = 'phoneTaken';
    else if (!r.student_name) error = 'nameMissing';
    else if (!r.parent_name && !parent?.name) error = 'parentNameMissing';
    else if (
      r.parent_name.length > LIMITS.parentName ||
      r.student_name.length > LIMITS.fullName ||
      r.grade.length > LIMITS.grade ||
      r.address_note.length > LIMITS.addressNote
    )
      error = 'tooLong';
    else if (
      (lat === null) !== (lng === null) ||
      Number.isNaN(lat) ||
      Number.isNaN(lng) ||
      (lat !== null && Math.abs(lat) > 90) ||
      (lng !== null && Math.abs(lng) > 180)
    )
      error = 'homeInvalid';
    else if (r.route_name && !routeId) error = 'routeUnknown';

    const validHome = error === null && lat !== null && lng !== null;
    return {
      rowNo: r.rowNo,
      status: error ? 'problem' : 'add',
      error,
      parentPhone: phone,
      parentName: r.parent_name || parent?.name || '',
      fullName: r.student_name,
      grade: r.grade,
      addressNote: r.address_note,
      lat: validHome ? lat : null,
      lng: validHome ? lng : null,
      routeId: error ? null : routeId,
      parentExists: Boolean(parent?.sameSchool),
    };
  });

  // The same phone with different parent names: probably a typo in the phone. Nothing is merged;
  // every row of that phone waits for the admin to fix the file.
  const namesByPhone = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!row.parentPhone || row.error === 'phoneTaken' || row.error === 'phoneInvalid') continue;
    const names = namesByPhone.get(row.parentPhone) ?? new Set<string>();
    const given = records.find((r) => r.rowNo === row.rowNo)?.parent_name ?? '';
    if (given) names.add(nameKey(given));
    const known = existing.parentsByPhone.get(row.parentPhone);
    if (known?.sameSchool && known.name) names.add(nameKey(known.name));
    namesByPhone.set(row.parentPhone, names);
  }
  for (const row of rows) {
    if (row.parentPhone && (namesByPhone.get(row.parentPhone)?.size ?? 0) > 1 && row.status !== 'problem') {
      row.status = 'problem';
      row.error = 'review';
      row.lat = null;
      row.lng = null;
      row.routeId = null;
    }
  }

  // The same child twice (in the file, or already in the app): keep the first, skip the rest.
  const seen = new Set(existing.studentKeys);
  for (const row of rows) {
    if (row.status !== 'add' || !row.parentPhone) continue;
    const key = studentKey(row.parentPhone, row.fullName);
    if (seen.has(key)) row.status = 'duplicate';
    else seen.add(key);
  }

  const adds = rows.filter((r) => r.status === 'add');
  const childrenByPhone = new Map<string, { count: number; exists: boolean }>();
  for (const row of adds) {
    const phone = row.parentPhone as string;
    const entry = childrenByPhone.get(phone) ?? { count: 0, exists: row.parentExists };
    entry.count += 1;
    childrenByPhone.set(phone, entry);
  }
  const parents = [...childrenByPhone.values()];

  return {
    rows,
    totals: {
      rows: rows.length,
      students: adds.length,
      parentsNew: parents.filter((p) => !p.exists).length,
      parentsReused: parents.filter((p) => p.exists).length,
      multiChildParents: parents.filter((p) => p.count > 1).length,
      duplicates: rows.filter((r) => r.status === 'duplicate').length,
      problems: rows.filter((r) => r.status === 'problem').length,
      noHome: adds.filter((r) => r.lat === null).length,
      noRoute: adds.filter((r) => r.routeId === null).length,
    },
  };
}
