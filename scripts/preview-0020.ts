// READ-ONLY preview of migration 0020 (one parent per student, no duplicates, UPPERCASE names).
// Run:  npx tsx scripts/preview-0020.ts
// Counts what the migration WOULD change. It writes nothing and prints NO names (real children).
import { createClient } from '@supabase/supabase-js';
import { cleanPersonName, personNameOk } from '../src/lib/names';
import type { Database } from '../src/types/database';
import { loadEnv, need } from './lib/env';

loadEnv();

const db = createClient<Database>(need('NEXT_PUBLIC_SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

async function readAll<T>(page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

async function main(): Promise<void> {
  const [schools, students, profiles, links] = await Promise.all([
    readAll((a, b) => db.from('schools').select('id, name').range(a, b)),
    readAll((a, b) => db.from('students').select('id, school_id, full_name, grade, created_at').range(a, b)),
    readAll((a, b) => db.from('profiles').select('id, role, full_name').range(a, b)),
    readAll((a, b) => db.from('parent_links').select('parent_id, student_id, created_at').range(a, b)),
  ]);
  const schoolName = new Map(schools.map((s) => [s.id, s.name]));

  // 1. names
  const studentChanged = students.filter((s) => cleanPersonName(s.full_name) !== s.full_name && cleanPersonName(s.full_name) !== '');
  const studentBad = students.filter((s) => !personNameOk(cleanPersonName(s.full_name)));
  const profileChanged = profiles.filter((p) => cleanPersonName(p.full_name) !== p.full_name);
  const profileBad = profiles.filter((p) => p.full_name.trim() !== '' && !personNameOk(cleanPersonName(p.full_name)));

  // 2. one parent per student: keep the oldest link
  const byStudent = new Map<string, typeof links>();
  for (const l of links) byStudent.set(l.student_id, [...(byStudent.get(l.student_id) ?? []), l]);
  let extraLinks = 0;
  const keptParent = new Map<string, string>();
  for (const [studentId, list] of byStudent) {
    const sorted = [...list].sort((x, y) => x.created_at.localeCompare(y.created_at) || x.parent_id.localeCompare(y.parent_id));
    const oldest = sorted[0];
    if (oldest) keptParent.set(studentId, oldest.parent_id);
    extraLinks += sorted.length - 1;
  }
  const studentsWithExtra = [...byStudent.values()].filter((l) => l.length > 1).length;

  // 3. duplicates (after 1 + 2): same school + name + grade + parent name; keep the oldest
  const parentName = new Map(profiles.map((p) => [p.id, cleanPersonName(p.full_name)]));
  const groups = new Map<string, typeof students>();
  for (const s of students) {
    const parent = keptParent.get(s.id);
    if (!parent) continue;
    const key = [s.school_id, cleanPersonName(s.full_name) || s.full_name, s.grade.trim().toUpperCase(), parentName.get(parent) ?? ''].join('|');
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const dupBySchool = new Map<string, number>();
  for (const list of groups.values()) {
    const first = list[0];
    if (!first || list.length < 2) continue;
    dupBySchool.set(first.school_id, (dupBySchool.get(first.school_id) ?? 0) + list.length - 1);
  }
  const dupTotal = [...dupBySchool.values()].reduce((a, b) => a + b, 0);

  console.log('\nMigration 0020 preview (nothing was changed)\n');
  console.log(`Students: ${students.length} · accounts: ${profiles.length} · parent links: ${links.length}`);
  console.log('\n1. Names');
  console.log(`   ${studentChanged.length} student names will be turned into UPPERCASE / cleaned`);
  console.log(`   ${profileChanged.length} account names will be turned into UPPERCASE / cleaned`);
  console.log(`   ${studentBad.length} student names are NOT English letters → "Fix name" for an admin`);
  console.log(`   ${profileBad.length} account names are NOT English letters → "Fix name" for an admin`);
  for (const role of ['parent', 'driver', 'admin', 'owner'] as const) {
    const n = profileBad.filter((p) => p.role === role).length;
    if (n > 0) console.log(`      of which ${role}: ${n}`);
  }
  console.log('\n2. One parent per student');
  console.log(`   ${studentsWithExtra} students have more than one parent → ${extraLinks} newer parent links will be removed`);
  console.log('\n3. Duplicate students (oldest kept, newer DELETED with their stops and trip history)');
  console.log(`   ${dupTotal} students will be deleted`);
  for (const [school, n] of dupBySchool) console.log(`      ${schoolName.get(school) ?? school}: ${n}`);
  console.log(`\n4. Gender: ${students.length} students start with no gender ("Gender missing" until an admin picks Boy/Girl)\n`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
