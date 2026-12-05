// Fills the database with FAKE test data.  Run:  npm run seed   (safe to run again)
//
//   1 owner · 2 schools (A in Erbil, B in Sulaymaniyah) · 1 admin per school
//   School A: 1 driver, 2 parents, 4 students with homes, 1 bus, 1 morning route
//   School B: 1 student, 1 bus (only to prove School A and B cannot see each other)
import { createClient, type User } from '@supabase/supabase-js';
import { deriveDriverPassword, driverEmail } from '../src/lib/auth/driver-credentials';
import type { Database, TablesInsert } from '../src/types/database';
import { loadEnv, need } from './lib/env';
import { assertFakeDataOnly } from './lib/guard';
import { EMAILS, IDS, PARENT_A_CHILDREN, PARENT_B_CHILDREN, STUDENTS, toWkt } from './lib/test-data';

loadEnv();

const admin = createClient<Database>(need('NEXT_PUBLIC_SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const PASSWORD = need('SEED_PASSWORD');
const PEPPER = need('DRIVER_PIN_PEPPER');
const DRIVER_PHONE = process.env.SEED_DRIVER_PHONE ?? '+9647500000010';
const DRIVER_PIN = process.env.SEED_DRIVER_PIN ?? '1234';
const PARENT_A_PHONE = need('TEST_PARENT_A_PHONE');
const PARENT_B_PHONE = need('TEST_PARENT_B_PHONE');

function fail(step: string, error: { message: string } | null): never {
  console.error(`\n✗ ${step}: ${error?.message ?? 'unknown error'}\n`);
  process.exit(1);
}

async function findUser(match: (user: User) => boolean): Promise<string | null> {
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) fail('list users', error);
    const hit = data.users.find(match);
    if (hit) return hit.id;
    if (data.users.length < 1000) return null;
  }
  return null;
}

/** Creates the login if it does not exist; resets its password if it does. */
async function ensureUser(spec: { email?: string; phone?: string; password?: string }): Promise<string> {
  const phone = spec.phone?.replace(/^\+/, '');
  const email = spec.email?.toLowerCase();
  const existing = await findUser((user) => (email ? user.email === email : user.phone === phone));
  if (existing) {
    if (spec.password) {
      const { error } = await admin.auth.admin.updateUserById(existing, { password: spec.password });
      if (error) fail(`update ${email ?? phone}`, error);
    }
    return existing;
  }
  const { data, error } = await admin.auth.admin.createUser({
    email,
    phone,
    password: spec.password,
    email_confirm: email ? true : undefined,
    phone_confirm: phone ? true : undefined,
  });
  if (error || !data.user) fail(`create ${email ?? phone}`, error);
  return data.user.id;
}

async function main(): Promise<void> {
  console.log('Seeding fake test data…');
  await assertFakeDataOnly(admin, 'Seed');

  // ── schools ──
  {
    const { error } = await admin.from('schools').upsert([
      { id: IDS.schoolA, name: 'Test School A', city: 'Erbil', plan: 'trial', bus_limit: 3, active: true, default_locale: 'ckb' },
      { id: IDS.schoolB, name: 'Test School B', city: 'Sulaymaniyah', plan: 'trial', bus_limit: 2, active: true, default_locale: 'ckb' },
    ]);
    if (error) fail('schools', error);
  }

  // ── logins ──
  const ownerId = await ensureUser({ email: EMAILS.owner, password: PASSWORD });
  const adminAId = await ensureUser({ email: EMAILS.adminA, password: PASSWORD });
  const adminBId = await ensureUser({ email: EMAILS.adminB, password: PASSWORD });
  const driverId = await ensureUser({
    email: driverEmail(DRIVER_PHONE),
    password: deriveDriverPassword(PEPPER, DRIVER_PHONE, DRIVER_PIN),
  });
  const parentAId = await ensureUser({ phone: PARENT_A_PHONE });
  const parentBId = await ensureUser({ phone: PARENT_B_PHONE });

  {
    const { error } = await admin.from('profiles').upsert([
      { id: ownerId, school_id: null, full_name: 'Test Owner', role: 'owner', locale: 'ckb' },
      { id: adminAId, school_id: IDS.schoolA, full_name: 'Test Admin A', role: 'admin', locale: 'ckb' },
      { id: adminBId, school_id: IDS.schoolB, full_name: 'Test Admin B', role: 'admin', locale: 'ckb' },
      { id: driverId, school_id: IDS.schoolA, full_name: 'Test Driver 1', phone: DRIVER_PHONE, role: 'driver', locale: 'ckb' },
      { id: parentAId, school_id: IDS.schoolA, full_name: 'Test Parent A', phone: PARENT_A_PHONE, role: 'parent', locale: 'ckb' },
      { id: parentBId, school_id: IDS.schoolA, full_name: 'Test Parent B', phone: PARENT_B_PHONE, role: 'parent', locale: 'ckb' },
    ]);
    if (error) fail('profiles', error);
  }

  // ── students with homes ──
  {
    const { error } = await admin.from('students').upsert(
      STUDENTS.map((s) => ({
        id: s.id,
        school_id: s.school,
        full_name: s.name,
        grade: s.grade,
        home: toWkt(s.home),
        address_note: s.note,
        active: true,
      })),
    );
    if (error) fail('students', error);
  }

  // ── parents ↔ children ──
  {
    const rows = [
      ...PARENT_A_CHILDREN.map((student_id) => ({ parent_id: parentAId, student_id, school_id: IDS.schoolA })),
      ...PARENT_B_CHILDREN.map((student_id) => ({ parent_id: parentBId, student_id, school_id: IDS.schoolA })),
    ];
    const { error } = await admin.from('parent_links').upsert(rows);
    if (error) fail('parent_links', error);
  }

  // ── buses (insert only if missing: the bus-limit check runs on every insert) ──
  const buses: TablesInsert<'buses'>[] = [
    { id: IDS.busA, school_id: IDS.schoolA, plate: 'TEST-A-001', seats: 30 },
    { id: IDS.busB, school_id: IDS.schoolB, plate: 'TEST-B-001', seats: 24 },
  ];
  for (const bus of buses) {
    if (!bus.id) continue;
    const { data: existing, error: readError } = await admin.from('buses').select('id').eq('id', bus.id).maybeSingle();
    if (readError) fail('buses', readError);
    if (!existing) {
      const { error } = await admin.from('buses').insert(bus);
      if (error) fail('buses', error);
    }
  }

  // ── one morning route with 4 stops ──
  {
    const { error } = await admin.from('routes').upsert({
      id: IDS.routeA,
      school_id: IDS.schoolA,
      name: 'Test Morning Route',
      type: 'morning',
      bus_id: IDS.busA,
      driver_id: driverId,
      start_time: '07:00',
      active: true,
    });
    if (error) fail('routes', error);

    const { error: deleteError } = await admin.from('route_stops').delete().eq('route_id', IDS.routeA);
    if (deleteError) fail('route_stops', deleteError);
    const stops = [IDS.student1, IDS.student2, IDS.student3, IDS.student4].map((student_id, index) => ({
      route_id: IDS.routeA,
      student_id,
      school_id: IDS.schoolA,
      stop_order: index + 1,
    }));
    const { error: insertError } = await admin.from('route_stops').insert(stops);
    if (insertError) fail('route_stops', insertError);
  }

  console.log('\n✓ Done. Test logins (all fake):\n');
  console.table([
    { role: 'Owner', login: EMAILS.owner, secret: 'SEED_PASSWORD', tab: 'School staff' },
    { role: 'Admin, School A', login: EMAILS.adminA, secret: 'SEED_PASSWORD', tab: 'School staff' },
    { role: 'Admin, School B', login: EMAILS.adminB, secret: 'SEED_PASSWORD', tab: 'School staff' },
    { role: 'Driver, School A', login: DRIVER_PHONE, secret: `PIN ${DRIVER_PIN}`, tab: 'Driver' },
    { role: 'Parent A', login: PARENT_A_PHONE, secret: 'TEST_OTP_CODE', tab: 'Parent' },
    { role: 'Parent B', login: PARENT_B_PHONE, secret: 'TEST_OTP_CODE', tab: 'Parent' },
  ]);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
