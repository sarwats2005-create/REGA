// PRIVACY TEST: logs in as real users (with the public key, like the app does) and tries to
// read things they must NOT see. Every line must say PASS.  Run:  npm run test:privacy
//
// Needs: npm run seed first, and the 2 test phone numbers added in Supabase (README step 5).
import { createHash, randomBytes } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { authPhone, deriveDriverPassword, deriveParentPassword, driverEmail } from '../src/lib/auth/driver-credentials';
import type { Database } from '../src/types/database';
import { loadEnv, need } from './lib/env';
import { assertFakeDataOnly } from './lib/guard';
import { EMAILS, IDS, NUMBER_WORDS, PARENT_B1_PHONE, STUDENTS, todayBaghdad } from './lib/test-data';

loadEnv();

type Client = SupabaseClient<Database>;

const URL = need('NEXT_PUBLIC_SUPABASE_URL');
const ANON = need('NEXT_PUBLIC_SUPABASE_ANON_KEY');
const service = createClient<Database>(URL, need('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

function publicClient(): Client {
  return createClient<Database>(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
}

let failures = 0;
function check(name: string, pass: boolean, detail?: string): void {
  if (!pass) failures += 1;
  console.log(`${pass ? '  PASS' : '  FAIL'}  ${name}${!pass && detail ? `  →  ${detail}` : ''}`);
}

function section(title: string): void {
  console.log(`\n── ${title}`);
}

async function loginParent(phone: string): Promise<{ client: Client; userId: string }> {
  const client = publicClient();
  const { error: sendError } = await client.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
  if (sendError) {
    throw new Error(
      `Could not send a code to ${phone}: ${sendError.message}\n` +
        '  Did you add the test phone numbers in Supabase (README step 5)? If you just ran the test, wait 60 seconds.',
    );
  }
  const { data, error } = await client.auth.verifyOtp({ phone, token: need('TEST_OTP_CODE'), type: 'sms' });
  if (error || !data.user) throw new Error(`Code for ${phone} was refused: ${error?.message ?? 'no user'}`);
  return { client, userId: data.user.id };
}

/**
 * Staff logins use a one-time server link (no password), so the test keeps working after
 * someone changes their password in the app.
 */
async function loginStaff(email: string): Promise<Client> {
  const { data, error } = await service.auth.admin.generateLink({ type: 'magiclink', email });
  if (error || !data.properties?.hashed_token) throw new Error(`Login ${email} failed: ${error?.message}. Did you run npm run seed?`);
  const client = publicClient();
  const { error: verifyError } = await client.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: 'magiclink' });
  if (verifyError) throw new Error(`Login ${email} failed: ${verifyError.message}`);
  return client;
}

async function loginWithPassword(email: string, password: string): Promise<Client> {
  const client = publicClient();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Login ${email} failed: ${error.message}. Did you run npm run seed?`);
  return client;
}

/** Each "must see nothing" table read: an error or zero rows both count as PASS. */
async function seesNothing(client: Client, who: string, table: keyof Database['public']['Tables']): Promise<void> {
  const { data, error } = await client.from(table).select('*').limit(5);
  check(`${who} cannot read ${table}`, Boolean(error) || (data ?? []).length === 0, `got ${data?.length} rows`);
}

/**
 * The test's own route (owner decision 2026-12-09): Test School A is also the owner's real school, and its seeded route
 * now belongs to a real driver. So the test makes a temporary route for the test driver with the four test students,
 * and deletes it at the end. The seeded route is never changed.
 */
const TEMP_ROUTE_NAME = 'Test Privacy Route';
let ROUTE_A = '';

async function makeTestRoute(driverPhone: string): Promise<void> {
  await dropTestRoutes();
  const { data: driverRow, error: driverError } = await service.from('profiles').select('id').eq('role', 'driver').eq('phone', driverPhone).single();
  if (driverError || !driverRow) throw new Error(`No test driver ${driverPhone}. Did you run npm run seed?`);
  const { data: route, error } = await service
    .from('routes')
    .insert({ school_id: IDS.schoolA, name: TEMP_ROUTE_NAME, type: 'morning', start_time: '07:00', bus_id: IDS.busA, driver_id: driverRow.id })
    .select('id')
    .single();
  if (error || !route) throw new Error(`Could not make the test route: ${error?.message}`);
  ROUTE_A = route.id;
  const stops = [S.student1, S.student2, S.student3, S.student4].map((id, i) => ({
    route_id: route.id,
    student_id: id,
    school_id: IDS.schoolA,
    stop_order: i + 1,
  }));
  const { error: stopsError } = await service.from('route_stops').insert(stops);
  if (stopsError) throw new Error(`Could not add the test stops: ${stopsError.message}`);
}

/** Removes the test route(s), their trips and stops (also left-overs of a run that crashed). */
async function dropTestRoutes(): Promise<void> {
  const { data } = await service.from('routes').select('id').eq('school_id', IDS.schoolA).eq('name', TEMP_ROUTE_NAME);
  const ids = (data ?? []).map((r) => r.id);
  if (ids.length === 0) return;
  await service.from('trips').delete().in('route_id', ids);
  await service.from('route_stops').delete().in('route_id', ids);
  await service.from('routes').delete().in('id', ids);
}

/**
 * The test's own students (2026-12-12): the seeded students 1–4 on Test School A became real children in the app,
 * so the test makes 4 throw-away fake students (1 + 2 → Test Parent A, 3 + 4 → Test Parent B) and deletes them at the end.
 * Real children are never read or changed.
 */
const TEMP_STUDENT_PREFIX = 'TEST PRIVACY STUDENT ';
const tempStudentName = (n: 1 | 2 | 3 | 4) => `${TEMP_STUDENT_PREFIX}${NUMBER_WORDS[n]}`;
const S = { student1: '', student2: '', student3: '', student4: '' };
/** Test student 1's fake home: a "Picked up" tap must be sent from about here (migration 0023). */
const HOME1 = { p_lat: STUDENTS[0]?.home[1] ?? 0, p_lng: STUDENTS[0]?.home[0] ?? 0 };
function PARENT_A_KIDS(): string[] {
  return [S.student1, S.student2];
}

async function makeTestStudents(): Promise<void> {
  await dropTestStudents();
  const adminA = await loginStaff(EMAILS.adminA);
  const parentAId = await parentIdByPhone(need('TEST_PARENT_A_PHONE'));
  const parentBId = await parentIdByPhone(need('TEST_PARENT_B_PHONE'));
  for (const n of [1, 2, 3, 4] as const) {
    const seed = STUDENTS[n - 1];
    if (!seed) throw new Error(`No fake data for test student ${n}`);
    const { data, error } = await adminA.rpc('admin_create_student', {
      p_full_name: tempStudentName(n),
      p_grade: seed.grade,
      p_gender: seed.gender,
      p_address_note: seed.note,
      p_parent_id: n <= 2 ? parentAId : parentBId,
    });
    if (error || !data) throw new Error(`Could not make test student ${n}: ${error?.message}`);
    // Admins cannot set homes any more (migration 0022); the test puts the fake home in with the service key.
    const { error: homeError } = await service
      .from('students')
      .update({ home: `SRID=4326;POINT(${seed.home[0]} ${seed.home[1]})`, home_set_at: new Date().toISOString(), home_set_by: 'admin' })
      .eq('id', data);
    if (homeError) throw new Error(`Could not give test student ${n} a home: ${homeError.message}`);
    S[`student${n}`] = data;
  }
}

/** Removes the test's own students (also left-overs of a run that crashed). Needs the test route gone first. */
async function dropTestStudents(): Promise<void> {
  const { data } = await service.from('students').select('id').eq('school_id', IDS.schoolA).like('full_name', `${TEMP_STUDENT_PREFIX}%`);
  const ids = (data ?? []).map((r) => r.id);
  if (ids.length > 0) await service.from('students').delete().in('id', ids);
}

async function main(): Promise<void> {
  console.log('Rêga Bus privacy test (fake test data only)');
  await assertFakeDataOnly(service, 'Privacy test');
  const today = todayBaghdad();
  try {
    await dropTestRoutes();
    await makeTestStudents();
    await makeTestRoute(process.env.SEED_DRIVER_PHONE ?? '+9647500000010');
    await mainChecks(today);
  } finally {
    await dropTestRoutes();
    await dropTestStudents();
  }
  // Open live channels would keep the script running: stop here, after the clean-up.
  process.exit(process.exitCode ?? 0);
}

async function mainChecks(today: string): Promise<void> {

  // Clean any old test trip for today.
  await service.from('trips').delete().eq('route_id', ROUTE_A).eq('trip_date', today);

  const parentA = await loginParent(need('TEST_PARENT_A_PHONE'));
  const adminB = await loginStaff(EMAILS.adminB);
  const driverPhone = process.env.SEED_DRIVER_PHONE ?? '+9647500000010';
  const driver = await loginWithPassword(
    driverEmail(driverPhone),
    deriveDriverPassword(need('DRIVER_PIN_PEPPER'), driverPhone, process.env.SEED_DRIVER_PIN ?? '1234'),
  );
  const anon = publicClient();
  const adminA = await loginStaff(EMAILS.adminA);
  // Parent A's consent is changed during the test and put back at the end.
  const { data: before } = await service.from('profiles').select('consent_at').eq('id', parentA.userId).single();
  const originalConsent = before?.consent_at ?? null;

  let tripId: string | null = null;
  try {
    // ════════════════ Phase 4: consent (also gives Parent A consent for the checks below) ════════════════
    await consentChecks({ parentA, adminA, driver });

    // ════════════════ 1. No trip running ════════════════
    section('Parent A, no trip running');
    for (const table of ['students', 'route_stops', 'buses', 'routes', 'trips', 'trip_events', 'bus_positions', 'stop_etas'] as const) {
      await seesNothing(parentA.client, 'Parent A', table);
    }
    {
      const { data } = await parentA.client.from('profiles').select('id');
      check('Parent A sees only their own profile', (data ?? []).length === 1 && data?.[0]?.id === parentA.userId, `got ${data?.length} rows`);
    }
    // The truth, read with the service key: Parent A's 2 test children, plus any demo children (npm run demo).
    const { data: ownLinks } = await service.from('parent_links').select('student_id').eq('parent_id', parentA.userId);
    const ownIds = new Set((ownLinks ?? []).map((r) => r.student_id));
    const hasTestChildren = PARENT_A_KIDS().every((id) => ownIds.has(id));
    {
      const { data } = await parentA.client.from('parent_links').select('parent_id, student_id');
      const rows = data ?? [];
      check(
        'Parent A sees only their own child links',
        hasTestChildren && rows.length === ownIds.size && rows.every((r) => r.parent_id === parentA.userId && ownIds.has(r.student_id)),
        `got ${rows.length}, expected ${ownIds.size}`,
      );
    }
    {
      const { data, error } = await parentA.client.rpc('parent_children');
      const ids = new Set((data ?? []).map((r) => r.student_id));
      const onlyOwn = [...ids].every((id) => ownIds.has(id));
      check('parent_children() returns only Parent A’s own children', !error && onlyOwn && ids.size === ownIds.size, error?.message ?? `got ${[...ids].join(', ')}`);
    }
    {
      const { data, error } = await parentA.client.rpc('parent_child_live', { p_student_id: S.student3 });
      check('Parent A cannot open Parent B’s child (student 3)', Boolean(error) && !data?.length, 'function returned data');
    }
    {
      const { data, error } = await parentA.client.rpc('parent_child_live', { p_student_id: IDS.studentB1 });
      check('Parent A cannot open a School B child', Boolean(error) && !data?.length, 'function returned data');
    }
    {
      const { data, error } = await parentA.client.rpc('parent_child_live', { p_student_id: S.student1 });
      const row = data?.[0];
      check('Parent A sees own child’s home pin', !error && row?.home_lat != null, error?.message);
      check('Parent A sees NO bus position when no trip is running', !error && row?.bus_lat == null, 'bus position was returned');
    }
    {
      const { error } = await parentA.client.from('profiles').update({ role: 'owner' }).eq('id', parentA.userId);
      const { data: after } = await service.from('profiles').select('role').eq('id', parentA.userId).single();
      check('Parent A cannot make themselves owner', after?.role === 'parent', error?.message);
    }
    {
      const { error } = await parentA.client.from('students').insert({ school_id: IDS.schoolA, full_name: 'Hacker child' });
      check('Parent A cannot add students', Boolean(error));
    }

    section('School B admin');
    {
      const { data } = await adminB.from('students').select('id, school_id');
      const rows = data ?? [];
      check('Admin B sees no School A students', rows.every((r) => r.school_id === IDS.schoolB), `saw ${rows.length} rows`);
      check('Admin B sees their own School B student', rows.some((r) => r.school_id === IDS.schoolB));
    }
    {
      const { data } = await adminB.from('schools').select('id');
      check('Admin B sees only School B', (data ?? []).length === 1 && data?.[0]?.id === IDS.schoolB, `saw ${data?.length}`);
    }
    {
      const { data } = await adminB.from('profiles').select('school_id');
      check('Admin B sees no School A people', (data ?? []).every((r) => r.school_id === IDS.schoolB));
    }
    {
      await adminB.from('students').update({ full_name: 'CHANGED BY SCHOOL B' }).eq('id', S.student1);
      const { data: after } = await service.from('students').select('full_name').eq('id', S.student1).single();
      check('Admin B cannot change a School A student', after?.full_name === tempStudentName(1), `name is now ${after?.full_name}`);
    }
    {
      const { error } = await adminB.from('students').insert({ school_id: IDS.schoolA, full_name: 'Sneaky child' });
      check('Admin B cannot add a student to School A', Boolean(error));
    }
    for (const table of ['parent_links', 'routes', 'route_stops', 'buses', 'trips'] as const) {
      const { data } = await adminB.from(table).select('school_id');
      check(`Admin B sees no School A ${table}`, (data ?? []).every((r) => r.school_id === IDS.schoolB));
    }

    section('Logged out (no account)');
    for (const table of ['students', 'schools', 'profiles', 'bus_positions'] as const) {
      await seesNothing(anon, 'Logged-out visitor', table);
    }
    {
      const { error } = await anon.rpc('parent_children');
      check('Logged-out visitor cannot call parent functions', Boolean(error));
    }

    // ════════════════ Phase 2: admin views, stop order, location links ════════════════
    await phaseTwoChecks({ parentA: parentA.client, adminB, driver, anon });

    // ════════════════ 2. Trip running ════════════════
    section('Trip running on Test Morning Route');
    {
      const { data, error } = await driver.rpc('driver_start_trip', { p_route_id: ROUTE_A });
      if (error || !data) throw new Error(`Driver could not start the trip: ${error?.message}`);
      tripId = data;
      check('Driver can start a trip on their own route', true);
      const { error: posError } = await driver.rpc('driver_post_position', { p_trip_id: tripId, p_lat: 36.19, p_lng: 44.01 });
      check('Driver can send the bus position', !posError, posError?.message);
    }
    {
      const { data, error } = await driver.rpc('driver_trip_stops', { p_trip_id: tripId });
      check('Driver sees the 4 stops of their own trip', !error && data?.length === 4, error?.message ?? `got ${data?.length}`);
    }
    await seesNothing(driver, 'Driver', 'students');
    await homeSyncChecks({ tripId, adminA, adminB, parentA: parentA.client, driver, anon });
    {
      // Phase 3: a tap sent twice (offline retry) is saved once; only the trip's driver can mark stops.
      const eventId = crypto.randomUUID();
      const args = { p_trip_id: tripId, p_student_id: S.student1, p_type: 'picked_up' as const, p_event_id: eventId, ...HOME1 };
      const first = await driver.rpc('driver_mark_stop', args);
      const again = await driver.rpc('driver_mark_stop', args);
      const { count } = await service.from('trip_events').select('*', { count: 'exact', head: true }).eq('id', eventId);
      check(
        'Driver can mark a stop; the same tap sent twice is saved once',
        !first.error && !again.error && count === 1,
        first.error?.message ?? again.error?.message ?? `saved ${count} times`,
      );
      const { error: parentError } = await parentA.client.rpc('driver_mark_stop', { ...args, p_event_id: null });
      check('Parent A cannot mark stops', Boolean(parentError));
      const { error: adminError } = await adminB.rpc('driver_mark_stop', { ...args, p_event_id: null });
      check('School B admin cannot mark stops', Boolean(adminError));
      const { error: otherChild } = await driver.rpc('driver_mark_stop', { p_trip_id: tripId, p_student_id: IDS.studentB1, p_type: 'picked_up' });
      check('Driver cannot mark a child who is not on the route', Boolean(otherChild));
      await service.from('trip_events').delete().eq('trip_id', tripId);
    }
    {
      // Migration 0023: "Picked up" only near the home, checked by the database (not only the button).
      // The bus position sent above (36.19, 44.01) is about 1.2 km from test home 1.
      const trip = tripId;
      const pickUp = (place: { p_lat?: number; p_lng?: number }) =>
        driver.rpc('driver_mark_stop', { p_trip_id: trip, p_student_id: S.student1, p_type: 'picked_up', ...place });
      const far = await pickUp({ p_lat: 36.19, p_lng: 44.01 });
      check('Picked up sent 1.2 km from the home is refused', Boolean(far.error?.message.includes('not_near_home')), far.error?.message ?? 'saved');
      // No place sent: the database uses the bus position nearest the tap (far → not_near_home), or,
      // if none is within 2 minutes on a trip that has positions, refuses it (no_location).
      const noPlace = await pickUp({});
      check(
        'Picked up with no place sent is refused while the bus is far',
        /not_near_home|no_location/.test(noPlace.error?.message ?? ''),
        noPlace.error?.message ?? 'saved',
      );
      const absent = await driver.rpc('driver_mark_stop', { p_trip_id: tripId, p_student_id: S.student1, p_type: 'absent', p_lat: 36.19, p_lng: 44.01 });
      check('Absent has no distance rule', !absent.error, absent.error?.message);
      const { count } = await service.from('trip_events').select('*', { count: 'exact', head: true }).eq('trip_id', tripId).eq('type', 'picked_up');
      check('No refused pickup was saved', count === 0, `saved ${count}`);
      await service.from('trip_events').delete().eq('trip_id', tripId);
    }
    await navigationChecks({ tripId, parentA: parentA.client, adminA, adminB, driver, anon });
    {
      const { data, error } = await parentA.client.rpc('driver_trip_stops', { p_trip_id: tripId });
      check('Parent A cannot read the driver’s stop list', Boolean(error) || (data ?? []).length === 0, `got ${data?.length} stops`);
    }
    {
      const { data, error } = await parentA.client.rpc('parent_child_live', { p_student_id: S.student1 });
      check('Parent A sees the bus while the trip runs', !error && data?.[0]?.bus_lat != null, error?.message ?? 'no position');
    }
    await seesNothing(parentA.client, 'Parent A (during trip)', 'bus_positions');
    {
      const { data: a } = await parentA.client.rpc('can_listen_trip', { p_topic: `trip:${tripId}` });
      const { data: b } = await adminB.rpc('can_listen_trip', { p_topic: `trip:${tripId}` });
      check('Parent A may join the live bus channel', a === true);
      check('School B admin may NOT join School A’s live bus channel', b !== true);
    }
    await liveChecks({ tripId, parentA: parentA.client, parentAId: parentA.userId, adminB, driver, anon });
    await avatarChecks({ tripId, parentA: parentA.client, parentAId: parentA.userId, adminA, adminB, driver });
    await alertChecks({ tripId, parentA: parentA.client, parentAId: parentA.userId, adminB, driver, anon });
    {
      const { error } = await adminB.rpc('driver_post_position', { p_trip_id: tripId, p_lat: 1, p_lng: 1 });
      check('School B admin cannot send fake bus positions', Boolean(error));
    }
    await todayDashboardChecks({ tripId, parentA: parentA.client, adminA, adminB, driver, anon });

    // ════════════════ 3. Trip finished ════════════════
    section('Trip finished');
    {
      // Migration 0025: a trip ends only when every child is done (morning: picked up or absent).
      const open = await driver.rpc('driver_end_trip', { p_trip_id: tripId });
      check('Driver cannot end the trip while children are not marked', Boolean(open.error?.message.includes('stops_open')), open.error?.message ?? 'ended');
      const { error: adminBEnd } = await adminB.rpc('admin_end_trip', { p_trip_id: tripId });
      check('School B admin cannot end a School A trip', Boolean(adminBEnd));
      const { error: parentEnd } = await parentA.client.rpc('admin_end_trip', { p_trip_id: tripId });
      check('Parent A cannot end a trip', Boolean(parentEnd));
      const { error: parentDriverEnd } = await parentA.client.rpc('driver_end_trip', { p_trip_id: tripId });
      check('Parent A cannot end the driver’s trip', Boolean(parentDriverEnd));
      for (const id of [S.student1, S.student2, S.student3, S.student4]) {
        await driver.rpc('driver_mark_stop', { p_trip_id: tripId, p_student_id: id, p_type: 'absent' });
      }
      const { error } = await driver.rpc('driver_end_trip', { p_trip_id: tripId, p_reason: 'school_arrival' });
      check('Driver can end the trip once every child is marked', !error, error?.message);
      const { data: ended } = await service.from('trips').select('status, end_reason').eq('id', tripId).single();
      check('The trip records how it ended', ended?.status === 'finished' && ended?.end_reason === 'school_arrival', JSON.stringify(ended));
      const { error: again } = await driver.rpc('driver_end_trip', { p_trip_id: tripId });
      check('Ending an already ended trip again is accepted quietly (offline retry)', !again, again?.message);
      const { data } = await parentA.client.rpc('parent_child_live', { p_student_id: S.student1 });
      check('Parent A sees NO bus position after the trip ends', data?.[0]?.bus_lat == null, 'bus position was returned');
      const { data: listen } = await parentA.client.rpc('can_listen_trip', { p_topic: `trip:${tripId}` });
      check('Parent A may no longer join the live channel', listen !== true);
    }

    // ════════════════ Clean-up job: bus history older than 30 days is deleted ════════════════
    section('Clean-up job (every 15 minutes)');
    for (const [name, client] of [
      ['Parent A', parentA.client],
      ['School B admin', adminB],
      ['Driver', driver],
      ['Logged-out visitor', anon],
    ] as const) {
      const { error } = await client.rpc('cleanup_old_data');
      check(`${name} cannot run the clean-up job`, Boolean(error));
    }
    {
      const old = new Date(Date.now() - 31 * 24 * 3600_000).toISOString();
      const { data: rows } = await service
        .from('bus_positions')
        .insert([
          { trip_id: tripId, school_id: IDS.schoolA, location: 'SRID=4326;POINT(44.01 36.19)', at: old },
          { trip_id: tripId, school_id: IDS.schoolA, location: 'SRID=4326;POINT(44.01 36.19)', at: new Date().toISOString() },
        ])
        .select('id, at');
      const { error } = await service.rpc('cleanup_old_data');
      const ids = (rows ?? []).map((r) => r.id);
      const { data: left } = await service.from('bus_positions').select('id, at').in('id', ids);
      check(
        'Bus positions older than 30 days are deleted, newer ones kept',
        !error && (left ?? []).length === 1 && Date.parse(left?.[0]?.at ?? '') > Date.now() - 3600_000,
        error?.message ?? `kept ${left?.length}`,
      );
    }

    // ════════════════ School pin, afternoon auto-finish, admin End trip (migration 0025) ════════════════
    await service.from('trips').delete().eq('id', tripId);
    tripId = null;
    await schoolPlaceChecks({ adminA, adminB, parentA: parentA.client, driver, anon });
    await tripEndChecks({ adminA, driver });
    await twoTripChecks({ adminA, adminB, parentA: parentA.client, parentAId: parentA.userId, driver, anon });
    await driverReminderChecks({ parentA: parentA.client, driver, anon });

    // ════════════════ Driver PIN lock (T-09) ════════════════
    section('Driver PIN lock');
    {
      const phone = '+9647500000099'; // fake number, no account
      await service.from('login_attempts').delete().eq('phone', phone);
      for (const [name, client] of [
        ['Parent A', parentA.client],
        ['Driver', driver],
        ['Logged-out visitor', anon],
      ] as const) {
        const { error } = await client.rpc('driver_login_try', { p_phone: phone });
        check(`${name} cannot use the PIN try counter`, Boolean(error));
      }
      const tries = await Promise.all(
        Array.from({ length: 20 }, () => service.rpc('driver_login_try', { p_phone: phone })),
      );
      const allowed = tries.filter((r) => r.data?.[0]?.allowed === true).length;
      const failed = tries.find((r) => r.error);
      check('20 PIN tries at the same moment: only 5 may check a PIN', !failed && allowed === 5, failed?.error?.message ?? `${allowed} allowed`);
      const { data: after } = await service.rpc('driver_login_try', { p_phone: phone });
      check('After that, the phone is locked for about 15 minutes', after?.[0]?.allowed === false && (after?.[0]?.locked_minutes ?? 0) >= 14);
      await service.from('login_attempts').delete().eq('phone', phone);
    }

    // ════════════════ Import from a file (migration 0017) ════════════════
    await importChecks({ adminA, adminB, parentA: parentA.client, driver, anon });

    // ════════════════ Invite opened date (migration 0018) ════════════════
    await invitedChecks({ adminA, adminB, parentA: parentA.client, parentAId: parentA.userId, driver, anon });

    // ════════════════ Parent login link + PIN (migration 0019) ════════════════
    await loginLinkChecks({ adminA, adminB, parentA: parentA.client, driver, anon });
  } finally {
    if (tripId) await service.from('trips').delete().eq('id', tripId);
    await service.from('profiles').update({ consent_at: originalConsent }).eq('id', parentA.userId);
  }

  console.log(failures === 0 ? '\n✓ ALL PRIVACY CHECKS PASSED\n' : `\n✗ ${failures} PRIVACY CHECK(S) FAILED. Do not go live.\n`);
  process.exitCode = failures === 0 ? 0 : 1;
}

/**
 * Migration 0025: the school pin. Only a school's own admin sets it, only inside the service circle; the circle can
 * no longer be moved away from it; everyone of that school reads it, nobody else. School A is the owner's real
 * school, so its pin and circle are put back exactly as they were.
 */
async function schoolPlaceChecks(who: { adminA: Client; adminB: Client; parentA: Client; driver: Client; anon: Client }): Promise<void> {
  section('School pin (migration 0025)');
  const { data: before } = await service.from('schools').select('school_point, service_center, service_radius_m').eq('id', IDS.schoolA).single();
  const { data: beforeB } = await service.from('schools').select('school_point').eq('id', IDS.schoolB).single();
  try {
    const { data: area } = await who.adminA.rpc('school_service_area');
    const center = area?.[0];
    if (!center) throw new Error('School A has no service area');
    // About 1 km north of the circle's middle: inside any circle (1 km is the smallest allowed).
    const inside = { p_lat: center.lat + 0.005, p_lng: center.lng };
    const far = { p_lat: center.lat + 1, p_lng: center.lng };

    const out = await who.adminA.rpc('admin_set_school_point', far);
    check('Admin cannot put the school pin outside the service circle', Boolean(out.error?.message.includes('outside_area')), out.error?.message ?? 'saved');
    const ok = await who.adminA.rpc('admin_set_school_point', inside);
    check('Admin A can set their own school pin inside the circle', !ok.error, ok.error?.message);

    const { data: setA } = await service.from('schools').select('school_point').eq('id', IDS.schoolA).single();
    const elsewhere = { p_lat: inside.p_lat + 0.002, p_lng: inside.p_lng + 0.002 };
    for (const [name, client] of [
      ['School B admin', who.adminB],
      ['Parent A', who.parentA],
      ['Driver', who.driver],
      ['Logged-out visitor', who.anon],
    ] as const) {
      const { error } = await client.rpc('admin_set_school_point', elsewhere);
      const { data: after } = await service.from('schools').select('school_point').eq('id', IDS.schoolA).single();
      // School B admin may set School B's own pin (that is allowed); it must never move School A's.
      const refused = name === 'School B admin' || Boolean(error);
      check(`${name} cannot change School A’s pin`, refused && after?.school_point === setA?.school_point, error?.message);
    }
    // School B admin's call can only ever touch School B: put School B back.
    await service.from('schools').update({ school_point: beforeB?.school_point ?? null }).eq('id', IDS.schoolB);

    const near = (rows: { lat: number; lng: number }[] | null) =>
      (rows ?? []).length === 1 && Math.abs((rows?.[0]?.lat ?? 0) - inside.p_lat) < 1e-6 && Math.abs((rows?.[0]?.lng ?? 0) - inside.p_lng) < 1e-6;
    const { data: p, error: pe } = await who.parentA.rpc('school_place');
    check('Parent A sees their own school’s pin', !pe && near(p), pe?.message);
    const { data: d, error: de } = await who.driver.rpc('school_place');
    check('The driver sees their own school’s pin', !de && near(d), de?.message);
    const { data: b } = await who.adminB.rpc('school_place');
    check('School B admin does NOT see School A’s pin', !near(b));
    const { error: ae } = await who.anon.rpc('school_place');
    check('Logged-out visitor cannot read a school pin', Boolean(ae));

    const moved = await who.adminA.rpc('admin_set_service_area', { p_lat: center.lat + 2, p_lng: center.lng, p_radius_m: 5000 });
    check('The circle cannot be moved away from the school pin', Boolean(moved.error?.message.includes('school_outside_area')), moved.error?.message ?? 'moved');
  } finally {
    await service
      .from('schools')
      .update({ school_point: before?.school_point ?? null, service_center: before?.service_center, service_radius_m: before?.service_radius_m })
      .eq('id', IDS.schoolA);
  }
}

/** Migration 0025: an afternoon trip finishes itself after the last drop-off; a school admin can end a stuck trip. */
async function driverReminderChecks(who: { parentA: Client; driver: Client; anon: Client }): Promise<void> {
  section('Driver reminders (migration 0026)');
  const sub = {
    p_endpoint: 'https://push.example.com/rega-privacy-test-driver',
    p_subscription: { endpoint: 'https://push.example.com/rega-privacy-test-driver', keys: { p256dh: 'x'.repeat(20), auth: 'y'.repeat(10) } },
    p_locale: 'en' as const,
  };
  try {
    const parent = await who.parentA.rpc('driver_push_subscribe', sub);
    check('A parent cannot save a phone as a driver', parent.error !== null);
    const anon = await who.anon.rpc('driver_push_subscribe', sub);
    check('Not logged in cannot save a driver phone', anon.error !== null);
    const mine = await who.driver.rpc('driver_push_subscribe', sub);
    check('The driver can save their own phone for reminders', mine.error === null, mine.error?.message);
    for (const [name, client] of [
      ['Parent A', who.parentA],
      ['The driver', who.driver],
      ['Not logged in', who.anon],
    ] as const) {
      const { error } = await client.rpc('trip_driver_reminders');
      check(`${name} cannot read who gets a reminder`, error !== null);
    }
    const server = await service.rpc('trip_driver_reminders');
    check('The server can read due reminders', server.error === null, server.error?.message);
  } finally {
    await service.from('push_subscriptions').delete().eq('endpoint', sub.p_endpoint);
  }
}

async function tripEndChecks(who: { adminA: Client; driver: Client }): Promise<void> {
  section('When a trip ends (migration 0025)');
  const today = todayBaghdad();
  try {
    await service.from('trips').delete().eq('route_id', ROUTE_A).eq('trip_date', today);
    await service.from('routes').update({ type: 'afternoon', start_time: '13:30' }).eq('id', ROUTE_A);
    const { data: tripId, error } = await who.driver.rpc('driver_start_trip', { p_route_id: ROUTE_A });
    if (error || !tripId) throw new Error(`Driver could not start the afternoon trip: ${error?.message}`);
    for (const id of [S.student1, S.student2, S.student3]) {
      await who.driver.rpc('driver_mark_stop', { p_trip_id: tripId, p_student_id: id, p_type: 'absent' });
    }
    const { data: mid } = await service.from('trips').select('status').eq('id', tripId).single();
    check('Afternoon trip keeps running while a child is still on the bus', mid?.status === 'running', mid?.status);
    const eventId = crypto.randomUUID();
    const last = { p_trip_id: tripId, p_student_id: S.student4, p_type: 'dropped_off' as const, p_event_id: eventId };
    const drop = await who.driver.rpc('driver_mark_stop', last);
    const { data: done } = await service.from('trips').select('status, end_reason').eq('id', tripId).single();
    check(
      'The last drop-off finishes the afternoon trip by itself',
      !drop.error && done?.status === 'finished' && done?.end_reason === 'last_drop',
      drop.error?.message ?? JSON.stringify(done),
    );
    const retry = await who.driver.rpc('driver_mark_stop', last);
    check('The last drop-off sent again (offline retry) is accepted', !retry.error, retry.error?.message);

    await service.from('trips').delete().eq('id', tripId);
    await service.from('routes').update({ type: 'morning', start_time: '07:00' }).eq('id', ROUTE_A);
    const { data: stuck } = await who.driver.rpc('driver_start_trip', { p_route_id: ROUTE_A });
    if (!stuck) throw new Error('Driver could not start the stuck-trip test');
    const end = await who.adminA.rpc('admin_end_trip', { p_trip_id: stuck });
    const { data: closed } = await service.from('trips').select('status, end_reason').eq('id', stuck).single();
    check('School A admin can end a stuck trip of their own school', !end.error && closed?.status === 'finished' && closed?.end_reason === 'admin', end.error?.message);
    const twice = await who.adminA.rpc('admin_end_trip', { p_trip_id: stuck });
    check('Ending a finished trip again tells the admin it is not running', Boolean(twice.error?.message.includes('trip_not_running')), twice.error?.message);
  } finally {
    await service.from('trips').delete().eq('route_id', ROUTE_A).eq('trip_date', today);
    await service.from('routes').update({ type: 'morning', start_time: '07:00' }).eq('id', ROUTE_A);
  }
}

/** A throw-away afternoon driver for School A (fake number, deleted at the end). */
const PM_DRIVER_PHONE = '+9647500000088';
const PM_DRIVER_PIN = '4321';

async function dropPmDriver(): Promise<void> {
  const { data: profile } = await service.from('profiles').select('id').eq('role', 'driver').eq('phone', PM_DRIVER_PHONE).maybeSingle();
  if (profile) {
    await service.from('routes').update({ pm_driver_id: null }).eq('pm_driver_id', profile.id);
    await service.from('profiles').delete().eq('id', profile.id);
    await service.auth.admin.deleteUser(profile.id);
  }
}

/**
 * Migration 0028: every route does a morning and an afternoon trip. Who sees which trip ("morning only" children,
 * another afternoon driver), the afternoon order, the 2-hour end, and "Completed for today".
 */
async function twoTripChecks(who: { adminA: Client; adminB: Client; parentA: Client; parentAId: string; driver: Client; anon: Client }): Promise<void> {
  section('Two trips a day: morning + afternoon (migration 0028)');
  const today = todayBaghdad();
  const kids = [S.student1, S.student2, S.student3, S.student4];
  const statusOf = async (client: Client) => {
    const { data, error } = await client.rpc('route_day_status', {});
    return { row: (data ?? []).find((r) => r.route_id === ROUTE_A), error, count: (data ?? []).length };
  };
  await dropPmDriver();
  try {
    await service.from('trips').delete().eq('route_id', ROUTE_A).eq('trip_date', today);
    await service.from('routes').update({ type: 'morning', start_time: '07:00', pm_driver_id: null, pm_bus_id: null }).eq('id', ROUTE_A);
    await service.from('route_stops').update({ rides: 'both', pm_order: null }).eq('route_id', ROUTE_A);

    const { data: route } = await service.from('routes').select('afternoon_start').eq('id', ROUTE_A).single();
    check('A new route gets an afternoon start by itself', Boolean(route?.afternoon_start), route?.afternoon_start);

    // ── morning trip ──
    const { data: morning, error: mErr } = await who.driver.rpc('driver_start_trip', { p_route_id: ROUTE_A, p_leg: 'morning' });
    if (mErr || !morning) throw new Error(`Driver could not start the morning trip: ${mErr?.message}`);
    for (const id of kids) await who.driver.rpc('driver_mark_stop', { p_trip_id: morning, p_student_id: id, p_type: 'absent' });
    const endM = await who.driver.rpc('driver_end_trip', { p_trip_id: morning });
    check('The driver ends the morning trip when every child is marked', !endM.error, endM.error?.message);
    const afterMorning = await statusOf(who.adminA);
    check(
      'After the morning trip only, the route is NOT completed for today',
      afterMorning.row?.morning_status === 'finished' && afterMorning.row?.afternoon_status === null && afterMorning.row?.completed === false,
      afterMorning.error?.message ?? JSON.stringify(afterMorning.row),
    );

    // ── "morning only" child + afternoon order ──
    const rides = await who.adminA.from('route_stops').update({ rides: 'morning' }).eq('route_id', ROUTE_A).eq('student_id', S.student2).select('rides');
    check('School A admin can mark a child "morning only"', !rides.error && rides.data?.[0]?.rides === 'morning', rides.error?.message);
    const ridesB = await who.adminB.from('route_stops').update({ rides: 'afternoon' }).eq('route_id', ROUTE_A).select('rides');
    check('School B admin cannot change who rides on a School A route', (ridesB.data ?? []).length === 0);

    const { data: afternoon, error: aErr } = await who.driver.rpc('driver_start_trip', { p_route_id: ROUTE_A, p_leg: 'afternoon' });
    if (aErr || !afternoon) throw new Error(`Driver could not start the afternoon trip: ${aErr?.message}`);
    check('Morning and afternoon are two separate trips', afternoon !== morning);
    const { data: pmStops } = await who.driver.rpc('driver_trip_stops', { p_trip_id: afternoon });
    const pmIds = (pmStops ?? []).map((s) => s.student_id);
    check(
      'Afternoon list: without the "morning only" child, in reverse order',
      JSON.stringify(pmIds) === JSON.stringify([S.student4, S.student3, S.student1]),
      `${pmIds.length} stops`,
    );
    const onlyMorning = await who.driver.rpc('driver_mark_stop', { p_trip_id: afternoon, p_student_id: S.student2, p_type: 'absent' });
    check('The driver cannot mark a "morning only" child on the afternoon trip', Boolean(onlyMorning.error));

    const live2 = await who.parentA.rpc('parent_child_live', { p_student_id: S.student2 });
    check('Parent of a "morning only" child does not see the afternoon bus', !live2.error && live2.data?.[0]?.trip_id === null, live2.error?.message);
    const live1 = await who.parentA.rpc('parent_child_live', { p_student_id: S.student1 });
    check(
      'Parent of a child who rides home sees the afternoon trip',
      !live1.error && live1.data?.[0]?.trip_id === afternoon && live1.data?.[0]?.route_type === 'afternoon',
      live1.error?.message,
    );

    const badOrder = await who.adminA.rpc('admin_set_afternoon_order', { p_route_id: ROUTE_A, p_student_ids: kids });
    check('The afternoon order must hold exactly the children who ride home', Boolean(badOrder.error?.message.includes('bad_order')), badOrder.error?.message);
    const orderB = await who.adminB.rpc('admin_set_afternoon_order', { p_route_id: ROUTE_A, p_student_ids: [S.student1, S.student3, S.student4] });
    check('School B admin cannot set a School A afternoon order', Boolean(orderB.error));
    const orderA = await who.adminA.rpc('admin_set_afternoon_order', { p_route_id: ROUTE_A, p_student_ids: [S.student1, S.student3, S.student4] });
    const { data: ordered } = await who.driver.rpc('driver_trip_stops', { p_trip_id: afternoon });
    check(
      'School A admin sets an afternoon order and the driver follows it',
      !orderA.error && JSON.stringify((ordered ?? []).map((s) => s.student_id)) === JSON.stringify([S.student1, S.student3, S.student4]),
      orderA.error?.message,
    );
    const resave = await who.adminA.rpc('admin_set_route_stops', { p_route_id: ROUTE_A, p_student_ids: kids });
    const { data: kept } = await service.from('route_stops').select('rides').eq('route_id', ROUTE_A).eq('student_id', S.student2).single();
    check('Saving the morning order again keeps "morning only"', !resave.error && kept?.rides === 'morning', resave.error?.message);

    // ── another afternoon driver ──
    const pmPassword = deriveDriverPassword(need('DRIVER_PIN_PEPPER'), PM_DRIVER_PHONE, PM_DRIVER_PIN);
    const { data: made, error: makeErr } = await service.auth.admin.createUser({
      email: driverEmail(PM_DRIVER_PHONE),
      email_confirm: true,
      password: pmPassword,
      app_metadata: { kind: 'driver' },
    });
    if (makeErr || !made.user) throw new Error(`Could not make the afternoon test driver: ${makeErr?.message}`);
    const pmDriverId = made.user.id;
    const { error: profErr } = await service
      .from('profiles')
      .insert({ id: pmDriverId, school_id: IDS.schoolA, full_name: 'TEST PRIVACY PM DRIVER', phone: PM_DRIVER_PHONE, role: 'driver', locale: 'en' });
    if (profErr) throw new Error(`Could not make the afternoon test driver profile: ${profErr.message}`);
    const pmDriver = await loginWithPassword(driverEmail(PM_DRIVER_PHONE), pmPassword);

    const notDriver = await who.adminA.from('routes').update({ pm_driver_id: who.parentAId }).eq('id', ROUTE_A).select('id');
    check('Only a driver of the same school can be the afternoon driver', Boolean(notDriver.error));
    const pmB = await who.adminB.from('routes').update({ pm_driver_id: pmDriverId }).eq('id', ROUTE_A).select('id');
    check('School B admin cannot pick the afternoon driver of a School A route', (pmB.data ?? []).length === 0);
    const pmA = await who.adminA.from('routes').update({ pm_driver_id: pmDriverId }).eq('id', ROUTE_A).select('id');
    check('School A admin picks another driver for the afternoon', !pmA.error && (pmA.data ?? []).length === 1, pmA.error?.message);

    const { data: oldDriverStops } = await who.driver.rpc('driver_trip_stops', { p_trip_id: afternoon });
    check('The morning driver no longer sees the afternoon homes', (oldDriverStops ?? []).length === 0);
    const oldMark = await who.driver.rpc('driver_mark_stop', { p_trip_id: afternoon, p_student_id: S.student1, p_type: 'absent' });
    check('The morning driver cannot mark children on the afternoon trip', Boolean(oldMark.error));
    const { data: pmMorning } = await pmDriver.rpc('driver_trip_stops', { p_trip_id: morning });
    check('The afternoon driver does not see the morning trip', (pmMorning ?? []).length === 0);
    const { data: pmSees } = await pmDriver.rpc('driver_trip_stops', { p_trip_id: afternoon });
    check('The afternoon driver sees the afternoon homes', (pmSees ?? []).length === 3, `${pmSees?.length ?? 0} stops`);

    for (const id of [S.student1, S.student3, S.student4]) {
      await pmDriver.rpc('driver_mark_stop', { p_trip_id: afternoon, p_student_id: id, p_type: 'absent' });
    }
    const { data: pmDone } = await service.from('trips').select('status, end_reason').eq('id', afternoon).single();
    check('The last child marked finishes the afternoon trip', pmDone?.status === 'finished' && pmDone?.end_reason === 'last_drop', JSON.stringify(pmDone));

    // ── completed for today: who sees it ──
    const done = await statusOf(who.adminA);
    check('Both trips finished → School A admin sees "Completed for today"', done.row?.completed === true, done.error?.message ?? JSON.stringify(done.row));
    check('The morning driver sees their route\'s day', (await statusOf(who.driver)).row?.completed === true);
    check('The afternoon driver sees their route\'s day', (await statusOf(pmDriver)).row?.completed === true);
    check('School B admin does not see School A routes', (await statusOf(who.adminB)).row === undefined);
    const parentStatus = await statusOf(who.parentA);
    check('A parent sees no route list', parentStatus.count === 0);
    const anonStatus = await statusOf(who.anon);
    check('Not logged in sees no route list', anonStatus.count === 0);

    // ── 2-hour end ──
    await service.from('trips').delete().eq('route_id', ROUTE_A).eq('trip_date', today);
    const long = new Date(Date.now() - 130 * 60_000).toISOString();
    const short = new Date(Date.now() - 30 * 60_000).toISOString();
    const { data: made2, error: insErr } = await service
      .from('trips')
      .insert([
        { route_id: ROUTE_A, school_id: IDS.schoolA, trip_date: today, leg: 'morning', status: 'running', started_at: long },
        { route_id: ROUTE_A, school_id: IDS.schoolA, trip_date: today, leg: 'afternoon', status: 'running', started_at: short },
      ])
      .select('id, leg');
    if (insErr) throw new Error(`Could not make the 2-hour test trips: ${insErr.message}`);
    const clean = await service.rpc('cleanup_old_data');
    const { data: after } = await service.from('trips').select('leg, status, end_reason').in('id', (made2 ?? []).map((t) => t.id));
    const m = (after ?? []).find((t) => t.leg === 'morning');
    const a = (after ?? []).find((t) => t.leg === 'afternoon');
    check('A trip running for more than 2 hours ends by itself', !clean.error && m?.status === 'finished' && m?.end_reason === 'auto_2h', clean.error?.message ?? JSON.stringify(m));
    check('A trip running for 30 minutes keeps running', a?.status === 'running', JSON.stringify(a));
    check('One trip still running → not completed', (await statusOf(who.adminA)).row?.completed === false);
    await service.from('trips').update({ status: 'finished', ended_at: new Date().toISOString(), end_reason: 'auto_2h' }).eq('route_id', ROUTE_A).eq('leg', 'afternoon').eq('trip_date', today);
    check('Trips ended by the clock count: completed for today', (await statusOf(who.adminA)).row?.completed === true);
  } finally {
    await service.from('trips').delete().eq('route_id', ROUTE_A).eq('trip_date', today);
    await service.from('route_stops').update({ rides: 'both', pm_order: null }).eq('route_id', ROUTE_A);
    await service.from('routes').update({ type: 'morning', start_time: '07:00', pm_driver_id: null, pm_bus_id: null }).eq('id', ROUTE_A);
    await dropPmDriver();
  }
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

async function phaseTwoChecks(who: { parentA: Client; adminB: Client; driver: Client; anon: Client }): Promise<void> {
  const { parentA, adminB, driver, anon } = who;
  const adminA = await loginStaff(EMAILS.adminA);

  section('Admin screens (Phase 2)');
  const reads = [
    ['students_admin', (c: Client) => c.from('students_admin').select('id').limit(5)],
    ['school_overview', (c: Client) => c.from('school_overview').select('id').limit(5)],
    ['location_tokens', (c: Client) => c.from('location_tokens').select('id').limit(5)],
  ] as const;
  for (const [view, read] of reads) {
    for (const [name, client] of [
      ['Parent A', parentA],
      ['Driver', driver],
      ['Logged-out visitor', anon],
    ] as const) {
      const { data, error } = await read(client);
      check(`${name} cannot read ${view}`, Boolean(error) || (data ?? []).length === 0, `got ${data?.length} rows`);
    }
  }
  {
    const { data } = await adminB.from('students_admin').select('id, school_id');
    check('Admin B sees no School A students (with homes)', (data ?? []).every((r) => r.school_id === IDS.schoolB), `saw ${data?.length}`);
    const { data: overview } = await adminB.from('school_overview').select('id');
    check('Admin B sees only School B in the overview', (overview ?? []).length === 1 && overview?.[0]?.id === IDS.schoolB);
  }
  {
    const { data, error } = await adminA.from('students_admin').select('id, home_lat').eq('id', S.student1).maybeSingle();
    check('Admin A sees their own student’s home pin', !error && data?.home_lat != null, error?.message);
  }

  section('School days (fix phase 6)');
  {
    const days = async (id: string) => (await service.from('schools').select('school_days').eq('id', id).single()).data?.school_days ?? [];
    const beforeA = await days(IDS.schoolA);
    const beforeB = await days(IDS.schoolB);
    try {
      const { data, error } = await adminA.rpc('admin_set_school_days', { p_days: [4, 0, 1, 0] });
      check('Admin A can set their school days (sorted, no doubles)', !error && JSON.stringify(data) === '[0,1,4]', error?.message ?? JSON.stringify(data));
      check('…and it changes only School A', JSON.stringify(await days(IDS.schoolB)) === JSON.stringify(beforeB));
      const { error: bad } = await adminA.rpc('admin_set_school_days', { p_days: [7] });
      check('A day number outside 0–6 is refused', Boolean(bad));
      for (const [name, client] of [
        ['Parent A', parentA],
        ['Driver', driver],
        ['Logged-out visitor', anon],
      ] as const) {
        const { error: e } = await client.rpc('admin_set_school_days', { p_days: [5] });
        check(`${name} cannot change school days`, Boolean(e));
      }
      const { error: limit } = await adminA.from('schools').update({ bus_limit: 999 }).eq('id', IDS.schoolA).select('id');
      const { data: school } = await service.from('schools').select('bus_limit').eq('id', IDS.schoolA).single();
      check('Admin A still cannot change other school fields (bus limit)', Boolean(limit) || school?.bus_limit !== 999);
    } finally {
      await service.from('schools').update({ school_days: beforeA }).eq('id', IDS.schoolA);
    }
  }

  section('School hours (migration 0016)');
  {
    const hours = async (id: string) => {
      const { data } = await service.from('schools').select('school_start, school_end').eq('id', id).single();
      return `${data?.school_start}-${data?.school_end}`;
    };
    const beforeA = await (service.from('schools').select('school_start, school_end').eq('id', IDS.schoolA).single()).then((r) => r.data);
    const beforeB = await hours(IDS.schoolB);
    try {
      const { error } = await adminA.rpc('admin_set_school_hours', { p_start: '07:45', p_end: '13:15' });
      check('Admin A can set their school hours', !error && (await hours(IDS.schoolA)) === '07:45:00-13:15:00', error?.message);
      check('…and it changes only School A', (await hours(IDS.schoolB)) === beforeB);
      const { error: bad } = await adminA.rpc('admin_set_school_hours', { p_start: '14:00', p_end: '13:00' });
      check('School ending before it starts is refused', Boolean(bad));
      for (const [name, client] of [
        ['Parent A', parentA],
        ['Driver', driver],
        ['Logged-out visitor', anon],
      ] as const) {
        const { error: e } = await client.rpc('admin_set_school_hours', { p_start: '06:00', p_end: '12:00' });
        check(`${name} cannot change school hours`, Boolean(e));
      }
      const { error: direct } = await adminA.from('schools').update({ school_start: '05:00' }).eq('id', IDS.schoolA).select('id');
      check('Admin A cannot change school hours without the function', Boolean(direct) || (await hours(IDS.schoolA)) === '07:45:00-13:15:00');
    } finally {
      if (beforeA) await service.from('schools').update(beforeA).eq('id', IDS.schoolA);
    }
  }

  section('Stop order (Phase 2)');
  const order = [S.student1, S.student2, S.student3, S.student4];
  {
    const { error } = await adminB.rpc('admin_set_route_stops', { p_route_id: ROUTE_A, p_student_ids: [IDS.studentB1] });
    const { count } = await service.from('route_stops').select('*', { count: 'exact', head: true }).eq('route_id', ROUTE_A);
    check('Admin B cannot change School A’s route stops', Boolean(error) && count === 4, error?.message ?? `stops now ${count}`);
  }
  for (const [name, client] of [
    ['Parent A', parentA],
    ['Driver', driver],
    ['Logged-out visitor', anon],
  ] as const) {
    const { error } = await client.rpc('admin_set_route_stops', { p_route_id: ROUTE_A, p_student_ids: order });
    check(`${name} cannot change route stops`, Boolean(error));
  }
  {
    const { error } = await adminA.rpc('admin_set_route_stops', { p_route_id: ROUTE_A, p_student_ids: [S.student1, IDS.studentB1] });
    check('Admin A cannot put a School B child on a route', Boolean(error));
    const { data, error: okError } = await adminA.rpc('admin_set_route_stops', { p_route_id: ROUTE_A, p_student_ids: order });
    check('Admin A can save their own route’s stop order', !okError && data === 4, okError?.message);
  }

  await parentFirstChecks({ adminA, adminB, parentA, driver, anon });

  section('Home pin and service area: only the parent sets the home (owner rule 2026-12-13, migration 0022)');
  {
    const name = 'TEST STUDENT ADMIN HOME';
    const { error } = await adminA
      .from('students')
      .insert({ school_id: IDS.schoolA, full_name: name, gender: 'boy', grade: '1', home: 'SRID=4326;POINT(44.0 36.2)' });
    const { count } = await service.from('students').select('*', { count: 'exact', head: true }).eq('full_name', name);
    check('Admin A cannot add a student with a home', Boolean(error?.message.includes('home_parent_only')) && count === 0, error?.message ?? 'the insert worked');
  }
  {
    // The old calls are gone: the 7-argument create with a home, and the one-time location link.
    const loose = (c: Client) => c as unknown as LooseRpc;
    const { error } = await loose(adminA).rpc('admin_create_student', {
      p_full_name: 'TEST STUDENT OLD CREATE',
      p_grade: '1',
      p_gender: 'boy',
      p_address_note: '',
      p_lat: 36.2,
      p_lng: 44.0,
      p_parent_id: await parentIdByPhone(need('TEST_PARENT_A_PHONE')),
    });
    check('Admin A cannot create a student with a home (old call refused)', Boolean(error));
    const { error: info } = await loose(anon).rpc('location_link_info', { p_token: randomBytes(24).toString('base64url') });
    const { error: save } = await loose(anon).rpc('location_link_save', { p_token: randomBytes(24).toString('base64url'), p_lat: 36.2, p_lng: 44.0 });
    check('The old one-time location link is gone (no info, no save)', Boolean(info) && Boolean(save));
    const { error: link } = await adminA.from('location_tokens').insert({
      student_id: S.student1,
      school_id: IDS.schoolA,
      token_hash: hashToken(randomBytes(24).toString('base64url')),
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
    });
    check('Admin A can no longer make location links', Boolean(link));
  }
  {
    const { data: area, error } = await parentA.rpc('school_service_area');
    const row = area?.[0];
    check(
      'Parent A reads their own school’s service area (a circle)',
      !error && (area ?? []).length === 1 && Boolean(row) && (row?.radius_m ?? 0) >= 1000 && (row?.radius_m ?? 0) <= 60000,
      error?.message ?? JSON.stringify(area),
    );
    const { data: none, error: anonError } = await anon.rpc('school_service_area');
    check('A logged-out visitor cannot read a service area', Boolean(anonError) || (none ?? []).length === 0);
  }
  {
    const areaOf = async (c: Client) => (await c.rpc('school_service_area')).data?.[0] ?? null;
    const aBefore = await areaOf(adminA);
    const bArea = await areaOf(adminB);
    if (!aBefore || !bArea) throw new Error('Could not read the test schools’ service areas');
    // Admin B saves School B's own area again (same values, so nothing really changes).
    const { error } = await adminB.rpc('admin_set_service_area', { p_lat: bArea.lat, p_lng: bArea.lng, p_radius_m: bArea.radius_m });
    check('Admin B can set their own school’s service area', !error, error?.message);
    const aAfter = await areaOf(adminA);
    check('…and School A’s area stays the same', JSON.stringify(aAfter) === JSON.stringify(aBefore), JSON.stringify({ aBefore, aAfter }));
    const { error: small } = await adminB.rpc('admin_set_service_area', { p_lat: bArea.lat, p_lng: bArea.lng, p_radius_m: 500 });
    check('A service area under 1 km is refused', Boolean(small?.message.includes('area_invalid')), small?.message);
    for (const [name, client] of [
      ['Parent A', parentA],
      ['Driver', driver],
      ['Logged-out visitor', anon],
    ] as const) {
      const { error: notAdmin } = await client.rpc('admin_set_service_area', { p_lat: 36.19, p_lng: 44.0, p_radius_m: 59000 });
      check(`${name} cannot change a service area`, Boolean(notAdmin));
    }
    const { data: direct } = await adminA.from('schools').update({ service_radius_m: 59000 }).eq('id', IDS.schoolA).select('id');
    check('Admin A cannot change the area by writing the school row', (direct ?? []).length === 0 && JSON.stringify(await areaOf(adminA)) === JSON.stringify(aBefore));
  }
  {
    const { data, error } = await anon.rpc('server_find_auth_user', { p_email: EMAILS.owner, p_phone: null });
    check('Logged-out visitor cannot look up logins', Boolean(error) && !data);
    const { data: b, error: bError } = await adminB.rpc('server_find_auth_user', { p_email: EMAILS.owner, p_phone: null });
    check('School admins cannot look up logins', Boolean(bError) && !b);
  }
}

/** For calls to functions the app no longer has (not in the types any more): the test checks they are gone. */
type LooseRpc = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> };

/**
 * Phase C + owner rule 2026-12-13 (migration 0022): ONE home point for all of a parent's children, set ONLY by the
 * parent. The test makes its own throw-away parent (Test Parent A also has a real child) with two fake children on the
 * test route. When that parent saves a new home, the school admin and the route's driver (today's running trip) see
 * it at once; nobody else does, and an old trip shows no homes. Everything it made is deleted at the end.
 */
const HOME_PARENT_PHONE = '+9647500000098';
const HOME_PARENT_PIN = '2580';

async function dropHomeParent(): Promise<void> {
  const { data: profile } = await service.from('profiles').select('id').eq('role', 'parent').eq('phone', HOME_PARENT_PHONE).maybeSingle();
  const { data: kids } = await service.from('students').select('id').eq('school_id', IDS.schoolA).like('full_name', 'TEST STUDENT HOME %');
  const kidIds = (kids ?? []).map((k) => k.id);
  if (kidIds.length) {
    await service.from('route_stops').delete().in('student_id', kidIds);
    await service.from('students').delete().in('id', kidIds);
  }
  if (profile) {
    await service.from('profiles').delete().eq('id', profile.id);
    await service.auth.admin.deleteUser(profile.id);
  }
}

async function homeSyncChecks(who: { tripId: string; adminA: Client; adminB: Client; parentA: Client; driver: Client; anon: Client }): Promise<void> {
  const { tripId, adminA, adminB, parentA, driver, anon } = who;
  section('Home location: set by the parent only, seen by the right people (Phase C, migration 0022)');
  await dropHomeParent();
  const password = deriveParentPassword(need('DRIVER_PIN_PEPPER'), HOME_PARENT_PHONE, HOME_PARENT_PIN);
  const { data: user, error: userError } = await service.auth.admin.createUser({
    phone: authPhone(HOME_PARENT_PHONE),
    phone_confirm: true,
    password,
    app_metadata: { kind: 'parent' },
  });
  if (userError || !user.user) throw new Error(`Could not make the home test parent: ${userError?.message}`);
  const parentId = user.user.id;
  let oldTripId: string | null = null;
  try {
    const { error: profileError } = await service
      .from('profiles')
      .insert({ id: parentId, school_id: IDS.schoolA, full_name: 'TEST PARENT HOME', phone: HOME_PARENT_PHONE, role: 'parent', locale: 'en' });
    if (profileError) throw new Error(`Could not make the home test parent profile: ${profileError.message}`);
    const kids: string[] = [];
    for (const [name, gender] of [
      ['TEST STUDENT HOME ONE', 'boy'],
      ['TEST STUDENT HOME TWO', 'girl'],
    ] as const) {
      const { data, error } = await adminA.rpc('admin_create_student', {
        p_full_name: name,
        p_grade: '1',
        p_gender: gender,
        p_address_note: '',
        p_parent_id: parentId,
      });
      if (error || !data) throw new Error(`Could not make ${name}: ${error?.message}`);
      kids.push(data);
    }
    const [kidOne, kidTwo] = kids as [string, string];
    const { count: stopCount } = await service.from('route_stops').select('*', { count: 'exact', head: true }).eq('route_id', ROUTE_A);
    const { error: stopError } = await service.from('route_stops').insert(
      kids.map((id, i) => ({ route_id: ROUTE_A, student_id: id, school_id: IDS.schoolA, stop_order: (stopCount ?? 0) + i + 1 })),
    );
    if (stopError) throw new Error(`Could not add the home test children to the route: ${stopError.message}`);

    const homeParent = publicClient();
    const { error: loginError } = await homeParent.auth.signInWithPassword({ phone: authPhone(HOME_PARENT_PHONE), password });
    if (loginError) throw new Error(`The home test parent could not log in: ${loginError.message}`);

    const near = (a: number | null | undefined, b: number) => a != null && Math.abs(a - b) < 1e-6;
    const NEW = { lat: 36.2234, lng: 44.0456 };
    {
      const { error } = await adminA.from('students').update({ home: `SRID=4326;POINT(${NEW.lng} ${NEW.lat})` }).eq('id', kidOne);
      const { data } = await service.from('students_admin').select('home_lat').eq('id', kidOne).single();
      check(
        'Admin A cannot change a child’s home (only the parent can)',
        Boolean(error?.message.includes('home_parent_only')) && !near(data?.home_lat, NEW.lat),
        error?.message ?? 'the update worked',
      );
      const { error: by } = await adminA.from('students').update({ home_set_by: 'parent' }).eq('id', kidOne);
      check('Admin A cannot change who set the home', Boolean(by?.message.includes('home_parent_only')), by?.message ?? 'the update worked');
    }
    for (const [name, client] of [
      ['Admin A', adminA],
      ['Driver', driver],
      ['Logged-out visitor', anon],
    ] as const) {
      const { error } = await client.rpc('parent_set_home', { p_lat: NEW.lat, p_lng: NEW.lng });
      check(`${name} cannot use the parent’s home save`, Boolean(error));
    }
    {
      // Baghdad: far outside any Erbil school's circle (at most 60 km).
      const FAR = { lat: 33.3152, lng: 44.3661 };
      const { error } = await homeParent.rpc('parent_set_home', { p_lat: FAR.lat, p_lng: FAR.lng });
      const { data } = await service.from('students_admin').select('home_lat').in('id', kids);
      check(
        'A parent cannot set a home outside the school’s service area',
        Boolean(error?.message.includes('home_outside_area')) && (data ?? []).every((r) => r.home_lat === null),
        error?.message ?? 'it was saved',
      );
    }
    {
      const { data: count, error } = await homeParent.rpc('parent_set_home', { p_lat: NEW.lat, p_lng: NEW.lng });
      check('The parent saves a new home while the trip runs (one pin for both children)', !error && count === 2, error?.message ?? `children: ${count}`);
      const { data: mine } = await homeParent.rpc('parent_home');
      check('The parent reads back their own new home', near(mine?.[0]?.lat, NEW.lat) && mine?.[0]?.set_by === 'parent', JSON.stringify(mine));
      const { data: notMine } = await parentA.rpc('parent_home');
      check('Parent A does not get that home', !(notMine ?? []).some((h) => near(h.lat, NEW.lat) && near(h.lng, NEW.lng)), JSON.stringify(notMine));
    }
    {
      const { data } = await adminA.from('students_admin').select('id, home_lat, home_lng, home_set_by, home_set_at').in('id', kids);
      check(
        'School A admin sees the new home on both children, marked “set by parent” with a date',
        (data ?? []).length === 2 &&
          (data ?? []).every((r) => near(r.home_lat, NEW.lat) && near(r.home_lng, NEW.lng) && r.home_set_by === 'parent' && Boolean(r.home_set_at)),
        JSON.stringify(data),
      );
    }
    {
      const { data, error } = await driver.rpc('driver_trip_stops', { p_trip_id: tripId });
      const row = (data ?? []).find((r) => r.student_id === kidTwo);
      check('The route’s driver sees the new home on today’s trip', !error && near(row?.lat, NEW.lat) && near(row?.lng, NEW.lng), error?.message ?? JSON.stringify(row));
      const other = (data ?? []).find((r) => r.student_id === S.student1);
      check('…and another family’s child keeps its own home', Boolean(other) && !near(other?.lat, NEW.lat), JSON.stringify(other));
    }
    {
      const yesterday = new Date(Date.now() - 86400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
      const { data, error } = await service
        .from('trips')
        .insert({ route_id: ROUTE_A, school_id: IDS.schoolA, trip_date: yesterday, status: 'finished' })
        .select('id')
        .single();
      if (error || !data) throw new Error(`Could not make yesterday's test trip: ${error?.message}`);
      oldTripId = data.id;
      const { data: rows } = await driver.rpc('driver_trip_stops', { p_trip_id: oldTripId });
      check('The driver sees no homes on yesterday’s trip', (rows ?? []).length === 0, `got ${rows?.length} stops`);
    }
    {
      const { data } = await adminB.from('students_admin').select('id').eq('id', kidOne);
      check('School B admin cannot see the child or the home', (data ?? []).length === 0);
      const { data: stops } = await adminB.rpc('driver_trip_stops', { p_trip_id: tripId });
      check('School B admin gets no stops for the trip', (stops ?? []).length === 0);
    }
    {
      const { data } = await parentA.rpc('parent_children');
      check('Parent A (not this child’s parent) does not get the child', !(data ?? []).some((c) => c.student_id === kidOne));
      const { data: live, error } = await parentA.rpc('parent_child_live', { p_student_id: kidOne });
      check('Parent A cannot read the child’s live view', Boolean(error) || (live ?? []).length === 0);
    }
    await homeParent.auth.signOut();
  } finally {
    if (oldTripId) await service.from('trips').delete().eq('id', oldTripId);
    await dropHomeParent();
  }
}

async function parentIdByPhone(phone: string): Promise<string> {
  const { data, error } = await service.from('profiles').select('id').eq('role', 'parent').eq('phone', phone).single();
  if (error || !data) throw new Error(`No parent with phone ${phone}. Did you run npm run seed?`);
  return data.id;
}

// ════════════════ Migration 0014: a student needs a parent ════════════════

/**
 * Every temporary student name the parent-first and 0020 checks may create (also if a migration is missing
 * and an insert wrongly works). UPPERCASE A–Z only: that is how the database stores names (migration 0020).
 */
const PARENT_FIRST_TEMP_NAMES = [
  'TEST STUDENT NO PARENT',
  'TEST STUDENT WRONG SCHOOL PARENT',
  'TEST STUDENT OTHER SCHOOL',
  'TEST STUDENT EMPTY PARENTS',
  'TEST STUDENT BAD HOME',
  'TEST STUDENT BY PARENT A',
  'TEST STUDENT BY DRIVER',
  'TEST STUDENT BY LOGGED OUT VISITOR',
  'TEST STUDENT SERVER ONLY',
  'TEST STUDENT PARENT FIRST',
  'TEST STUDENT NO GENDER',
  'TEST STUDENT OTHER PARENT',
  'TEST STUDENT RENAME',
  'TEST STUDENT LOWER',
];

async function parentFirstChecks(who: { adminA: Client; adminB: Client; parentA: Client; driver: Client; anon: Client }): Promise<void> {
  try {
    await parentFirstChecksInner(who);
  } finally {
    await service.from('students').delete().in('full_name', PARENT_FIRST_TEMP_NAMES);
  }
}

async function parentFirstChecksInner(who: { adminA: Client; adminB: Client; parentA: Client; driver: Client; anon: Client }): Promise<void> {
  const { adminA, adminB, parentA, driver, anon } = who;
  section('A student needs a parent (migration 0014)');
  const parentAId = await parentIdByPhone(need('TEST_PARENT_A_PHONE'));
  const schoolBParentId = await parentIdByPhone(PARENT_B1_PHONE);
  const countByName = async (name: string) =>
    (await service.from('students').select('*', { count: 'exact', head: true }).eq('full_name', name)).count ?? -1;
  const args = (name: string, parent: string | null) => ({
    p_full_name: name,
    p_grade: '1',
    p_gender: 'boy' as const,
    p_address_note: 'Test home',
    // A wrong call (no parent) is sent on purpose by one check below.
    p_parent_id: parent as string,
  });

  {
    const name = 'TEST STUDENT NO PARENT';
    const { error } = await adminA.from('students').insert({ school_id: IDS.schoolA, full_name: name, gender: 'boy', grade: '1' });
    check(
      'Admin A cannot add a student without a parent (plain insert)',
      Boolean(error?.message.includes('student_needs_parent')) && (await countByName(name)) === 0,
      error?.message ?? 'the insert worked',
    );
  }
  {
    const name = 'TEST STUDENT WRONG SCHOOL PARENT';
    const { error } = await adminA.rpc('admin_create_student', args(name, schoolBParentId));
    check('Admin A cannot link a School B parent to a new student', Boolean(error) && (await countByName(name)) === 0, error?.message);
  }
  {
    const name = 'TEST STUDENT OTHER SCHOOL';
    const { error } = await adminB.rpc('admin_create_student', args(name, parentAId));
    check('Admin B cannot add a student with a School A parent', Boolean(error) && (await countByName(name)) === 0, error?.message);
  }
  {
    const { error } = await adminA.rpc('admin_create_student', args('TEST STUDENT EMPTY PARENTS', null));
    check('Admin A cannot add a student without a parent', Boolean(error?.message.includes('student_needs_parent')), error?.message);
  }
  for (const [name, client] of [
    ['PARENT A', parentA],
    ['DRIVER', driver],
    ['LOGGED OUT VISITOR', anon],
  ] as const) {
    const child = `TEST STUDENT BY ${name}`;
    const { error } = await client.rpc('admin_create_student', args(child, parentAId));
    check(`${name} cannot add students (admin_create_student)`, Boolean(error) && (await countByName(child)) === 0, error?.message);
  }
  {
    const { error } = await adminA.rpc('server_upsert_student', {
      p_id: '00000000-0000-4000-d000-0000000000ff',
      p_school_id: IDS.schoolA,
      p_full_name: 'TEST STUDENT SERVER ONLY',
      p_grade: '1',
      p_gender: 'boy',
      p_address_note: '',
      p_lat: null,
      p_lng: null,
      p_parent_id: parentAId,
    });
    check('School admins cannot call the server-only student function', Boolean(error) && (await countByName('TEST STUDENT SERVER ONLY')) === 0);
  }

  const { data: newId, error: createError } = await adminA.rpc('admin_create_student', args('TEST STUDENT PARENT FIRST', parentAId));
  check('Admin A can add a student together with their parent', !createError && Boolean(newId), createError?.message);
  if (!newId) return;
  try {
    {
      const { data: links } = await service.from('parent_links').select('parent_id, school_id').eq('student_id', newId);
      const { data: row } = await service.from('students').select('school_id, home_set_by').eq('id', newId).single();
      check(
        '…in School A, with exactly one parent link to Parent A and no home yet (only the parent sets it)',
        (links ?? []).length === 1 &&
          links?.[0]?.parent_id === parentAId &&
          links?.[0]?.school_id === IDS.schoolA &&
          row?.school_id === IDS.schoolA &&
          row?.home_set_by === null,
        JSON.stringify({ links, row }),
      );
    }
    {
      const { error } = await adminA.from('parent_links').delete().eq('student_id', newId);
      const { count } = await service.from('parent_links').select('*', { count: 'exact', head: true }).eq('student_id', newId);
      check(
        'Removing the only parent of a student is refused',
        Boolean(error?.message.includes('student_needs_parent')) && count === 1,
        error?.message ?? `links now ${count}`,
      );
    }
    await onlyOneParentChecks({ adminA, adminB, parentA, studentId: newId, parentAId, schoolBParentId, countByName, args });
    {
      const { error } = await adminA.from('students').delete().eq('id', newId);
      const { count } = await service.from('students').select('*', { count: 'exact', head: true }).eq('id', newId);
      check('Deleting the student itself is allowed (its parent link goes with it)', !error && count === 0, error?.message ?? `still ${count}`);
    }
  } finally {
    await service.from('students').delete().eq('id', newId);
  }
}

// ════════════════ Migration 0020: one parent, no duplicates, UPPERCASE names, gender ════════════════

type CreateArgs = {
  p_full_name: string;
  p_grade: string;
  p_gender: 'boy' | 'girl';
  p_address_note: string;
  p_parent_id: string;
};

async function onlyOneParentChecks(c: {
  adminA: Client;
  adminB: Client;
  parentA: Client;
  studentId: string;
  parentAId: string;
  schoolBParentId: string;
  countByName: (name: string) => Promise<number>;
  args: (name: string, parent: string | null) => CreateArgs;
}): Promise<void> {
  const { adminA, adminB, parentA, studentId, parentAId, schoolBParentId, countByName, args } = c;
  section('One parent per student, no duplicates, names, gender (migration 0020)');
  const parentBId = await parentIdByPhone(need('TEST_PARENT_B_PHONE'));
  const linksOf = async (id: string) => (await service.from('parent_links').select('parent_id').eq('student_id', id)).data ?? [];

  // ── one parent ──
  {
    const { error } = await adminA.from('parent_links').insert({ parent_id: parentBId, student_id: studentId, school_id: IDS.schoolA });
    const links = await linksOf(studentId);
    check(
      'A student cannot get a second parent (Parent B added to a Parent A child)',
      Boolean(error?.message.includes('parent_links_one_parent')) && links.length === 1 && links[0]?.parent_id === parentAId,
      error?.message ?? `links now ${links.length}`,
    );
  }

  // ── duplicates ──
  {
    const { error } = await adminA.rpc('admin_create_student', args('TEST STUDENT PARENT FIRST', parentAId));
    check(
      'The same child cannot be added twice (same name, class, gender, parent) → the existing child is named',
      Boolean(error?.message.includes('student_duplicate')) && error?.details === studentId && (await countByName('TEST STUDENT PARENT FIRST')) === 1,
      `${error?.message} / ${error?.details}`,
    );
    const { error: lower } = await adminA.rpc('admin_create_student', args('  test   student parent-first ', parentAId));
    check(
      '…also when typed in small letters, with extra spaces or a hyphen',
      Boolean(lower?.message.includes('student_duplicate')) && (await countByName('TEST STUDENT PARENT FIRST')) === 1,
      lower?.message,
    );
  }
  {
    // Same name and class, but another parent with another name = another child: allowed.
    const { data: otherId, error } = await adminA.rpc('admin_create_student', args('TEST STUDENT PARENT FIRST', parentBId));
    check('A child with the same name but a differently named parent is allowed', !error && Boolean(otherId), error?.message);
    if (otherId) await service.from('students').delete().eq('id', otherId);
    const { data: girlId, error: girlError } = await adminA.rpc('admin_create_student', {
      ...args('TEST STUDENT PARENT FIRST', parentAId),
      p_gender: 'girl',
    });
    check('…and so is the same name with the other gender', !girlError && Boolean(girlId), girlError?.message);
    if (girlId) await service.from('students').delete().eq('id', girlId);
  }
  {
    // Renaming a second child into the first one is a duplicate too.
    const { data: renameId } = await adminA.rpc('admin_create_student', args('TEST STUDENT RENAME', parentAId));
    if (renameId) {
      const { error } = await adminA.from('students').update({ full_name: 'TEST STUDENT PARENT FIRST' }).eq('id', renameId);
      const { data: row } = await service.from('students').select('full_name').eq('id', renameId).single();
      check(
        'Renaming another child into an existing one is refused',
        Boolean(error?.message.includes('student_duplicate')) && row?.full_name === 'TEST STUDENT RENAME',
        error?.message ?? `name is now ${row?.full_name}`,
      );
      await service.from('students').delete().eq('id', renameId);
    } else {
      check('Renaming another child into an existing one is refused', false, 'could not make the second child');
    }
  }

  // ── names ──
  {
    const { data: row } = await service.from('students').select('full_name').eq('id', studentId).single();
    check('Names are stored in UPPERCASE', row?.full_name === 'TEST STUDENT PARENT FIRST', row?.full_name);
    const { data: lowerId, error } = await adminA.rpc('admin_create_student', args('test  student lower', parentAId));
    const { data: lowerRow } = lowerId ? await service.from('students').select('full_name').eq('id', lowerId).single() : { data: null };
    check('Small letters are turned into UPPERCASE by the database', !error && lowerRow?.full_name === 'TEST STUDENT LOWER', error?.message ?? lowerRow?.full_name);
    if (lowerId) await service.from('students').delete().eq('id', lowerId);
    for (const [label, bad] of [
      ['digits', 'TEST STUDENT 9'],
      ['Kurdish letters', 'ئەحمەد کەریم'],
      ['an empty name', '   '],
    ] as const) {
      const before = await service.from('students').select('*', { count: 'exact', head: true }).eq('school_id', IDS.schoolA);
      const { error: nameError } = await adminA.rpc('admin_create_student', args(bad, parentAId));
      const after = await service.from('students').select('*', { count: 'exact', head: true }).eq('school_id', IDS.schoolA);
      check(`A student name with ${label} is refused`, Boolean(nameError?.message.includes('name_invalid')) && before.count === after.count, nameError?.message);
    }
    const { data: parentBefore } = await service.from('profiles').select('full_name').eq('id', parentAId).single();
    const { error: profileError } = await adminA.from('profiles').update({ full_name: 'تێست' }).eq('id', parentAId);
    const { data: parentRow } = await service.from('profiles').select('full_name').eq('id', parentAId).single();
    check(
      'A parent name in Kurdish letters is refused too',
      Boolean(profileError?.message.includes('name_invalid')) && parentRow?.full_name === parentBefore?.full_name,
      profileError?.message ?? parentRow?.full_name,
    );
  }

  // ── gender ──
  {
    const { error } = await adminA.rpc('admin_create_student', {
      ...args('TEST STUDENT NO GENDER', parentAId),
      p_gender: null as unknown as 'boy',
    });
    check('A new student needs a gender', Boolean(error?.message.includes('gender_missing')) && (await countByName('TEST STUDENT NO GENDER')) === 0, error?.message);
    const { error: clearError } = await adminA.from('students').update({ gender: null }).eq('id', studentId);
    const { data: row } = await service.from('students').select('gender').eq('id', studentId).single();
    check('A gender cannot be cleared once set', Boolean(clearError?.message.includes('gender_missing')) && row?.gender === 'boy', clearError?.message ?? String(row?.gender));
  }

  // ── class (migration 0021): KG or 1–12 only ──
  {
    for (const bad of ['13', '0', 'Grade 3', '']) {
      const { error } = await adminA.rpc('admin_create_student', { ...args('TEST STUDENT BAD CLASS', parentAId), p_grade: bad });
      check(`A new student with class "${bad}" is refused`, Boolean(error?.message.includes('grade_invalid')) && (await countByName('TEST STUDENT BAD CLASS')) === 0, error?.message);
    }
    const { error: kgError, data: kgId } = await adminA.rpc('admin_create_student', { ...args('TEST STUDENT KINDERGARTEN', parentAId), p_grade: 'KG' });
    check('A kindergarten student (KG) can be added', !kgError && Boolean(kgId), kgError?.message);
    if (kgId) await service.from('students').delete().eq('id', kgId);
    const { error: changeError } = await adminA.from('students').update({ grade: 'three' }).eq('id', studentId);
    const { data: row } = await service.from('students').select('grade').eq('id', studentId).single();
    check('A class cannot be changed to text', Boolean(changeError?.message.includes('grade_invalid')) && row?.grade === '1', changeError?.message ?? row?.grade);
  }

  // ── change parent (the app asks for the admin's password first; the database checks the school) ──
  {
    const { error: parentTry } = await parentA.rpc('admin_change_student_parent', { p_student_id: studentId, p_parent_id: parentAId });
    check('A parent cannot move a child to another parent', Boolean(parentTry));
    const { error: bTry } = await adminB.rpc('admin_change_student_parent', { p_student_id: studentId, p_parent_id: schoolBParentId });
    check('Admin B cannot move a School A child', Boolean(bTry) && (await linksOf(studentId))[0]?.parent_id === parentAId, bTry?.message);
    const { error: crossTry } = await adminA.rpc('admin_change_student_parent', { p_student_id: studentId, p_parent_id: schoolBParentId });
    check('Admin A cannot give a child to a School B parent', Boolean(crossTry) && (await linksOf(studentId))[0]?.parent_id === parentAId, crossTry?.message);

    const { error } = await adminA.rpc('admin_change_student_parent', { p_student_id: studentId, p_parent_id: parentBId });
    const links = await linksOf(studentId);
    check('Admin A can move the child to Parent B (still exactly one parent)', !error && links.length === 1 && links[0]?.parent_id === parentBId, error?.message ?? JSON.stringify(links));
    const { data: kids } = await parentA.rpc('parent_children');
    check('…and Parent A no longer sees that child', !(kids ?? []).some((k) => k.student_id === studentId));
  }
}

// ════════════════ Phase 4: parent consent and the live bus channel ════════════════

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function waitFor(test: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (test()) return true;
    await sleep(200);
  }
  return test();
}

/** Joins the PRIVATE Realtime channel like the parent's phone does, and records any bus position. */
async function listen(
  client: Client,
  topic: string,
): Promise<{ joined: boolean; why: string; got: () => boolean; payloads: unknown[]; stop: () => Promise<void> }> {
  await client.realtime.setAuth();
  let received = false;
  const payloads: unknown[] = [];
  let why = 'no answer in 15 s';
  const channel = client.channel(topic, { config: { private: true } }).on('broadcast', { event: 'position' }, (message) => {
    received = true;
    payloads.push(message.payload);
  });
  // The live client retries by itself after a hiccup, so wait up to 15 s for a successful join.
  const joined = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), 15_000);
    channel.subscribe((status, err) => {
      if (status === 'SUBSCRIBED') {
        clearTimeout(timer);
        resolve(true);
      } else {
        why = `${status} ${err?.message ?? ''}`.trim();
      }
    });
  });
  return {
    joined,
    why,
    got: () => received,
    payloads,
    stop: async () => {
      await client.removeChannel(channel);
    },
  };
}

async function consentChecks(who: { parentA: { client: Client; userId: string }; adminA: Client; driver: Client }): Promise<void> {
  const { parentA, adminA, driver } = who;
  section('Parent consent (Phase 4)');
  await service.from('profiles').update({ consent_at: null }).eq('id', parentA.userId);
  const consent = async () =>
    (await service.from('profiles').select('consent_at').eq('id', parentA.userId).single()).data?.consent_at ?? null;
  {
    const { data, error } = await parentA.client.rpc('parent_child_live', { p_student_id: S.student1 });
    check('Before accepting, Parent A sees no home pin and no bus', Boolean(error) && !data?.length, 'function returned data');
  }
  {
    await parentA.client.from('profiles').update({ consent_at: '2020-01-01T00:00:00Z' }).eq('id', parentA.userId);
    check('Parent A cannot write a made-up consent date', (await consent()) === null);
  }
  {
    await adminA.from('profiles').update({ consent_at: new Date().toISOString() }).eq('id', parentA.userId);
    check('A school admin cannot accept for a parent', (await consent()) === null);
    const { error: adminError } = await adminA.rpc('parent_give_consent');
    check('A school admin cannot use the parent consent function', Boolean(adminError));
    const { error: driverError } = await driver.rpc('parent_give_consent');
    check('A driver cannot use the parent consent function', Boolean(driverError));
  }
  {
    const { data, error } = await parentA.client.rpc('parent_give_consent');
    check('Parent A can accept the privacy notice', !error && Boolean(data) && (await consent()) !== null, error?.message);
  }
}

async function liveChecks(who: {
  tripId: string;
  parentA: Client;
  parentAId: string;
  adminB: Client;
  driver: Client;
  anon: Client;
}): Promise<void> {
  const { tripId, parentA, parentAId, adminB, driver, anon } = who;
  const topic = `trip:${tripId}`;

  section('Live bus channel (Phase 4)');
  const [a, b, nobody] = await Promise.all([listen(parentA, topic), listen(adminB, topic), listen(anon, topic)]);
  check('Parent A can join the private live bus channel', a.joined, a.why);
  check('School B admin cannot join School A’s live bus channel', !b.joined);
  check('A logged-out visitor cannot join the live bus channel', !nobody.joined);
  await sleep(4500); // the database keeps at most one position every 4 seconds
  const { error } = await driver.rpc('driver_post_position', { p_trip_id: tripId, p_lat: 36.1915, p_lng: 44.0121 });
  const got = await waitFor(a.got, 10_000);
  check('Parent A receives the new bus position live', !error && got, error?.message ?? 'nothing arrived in 10 s');
  check('School B admin and logged-out visitors receive nothing', !b.got() && !nobody.got());
  {
    // T-07: the channel only says "new position"; the place comes from parent_child_live (checked every time).
    const text = JSON.stringify(a.payloads);
    check(
      'The live message carries NO bus location (only a time)',
      got && !/"(lat|lng|latitude|longitude|location)"/.test(text) && !/36\.19|44\.01/.test(text),
      text,
    );
  }
  await Promise.all([a.stop(), b.stop(), nobody.stop()]);

  section('Child’s own stop done (Phase 4)');
  const markAbsent = (studentId: string) =>
    driver.rpc('driver_mark_stop', { p_trip_id: tripId, p_student_id: studentId, p_type: 'absent' });
  try {
    await markAbsent(S.student1);
    {
      const { data: one } = await parentA.rpc('parent_child_live', { p_student_id: S.student1 });
      const { data: two } = await parentA.rpc('parent_child_live', { p_student_id: S.student2 });
      check('Child 1 marked absent: Parent A sees no bus on child 1’s map', one?.[0]?.last_event === 'absent' && one?.[0]?.bus_lat == null);
      check('Child 2 still waiting: Parent A still sees the bus on child 2’s map', two?.[0]?.bus_lat != null);
      const { data: may } = await parentA.rpc('can_listen_trip', { p_topic: topic });
      check('Parent A may still join the channel while child 2 waits', may === true);
    }
    await markAbsent(S.student2);
    {
      const { data: may } = await parentA.rpc('can_listen_trip', { p_topic: topic });
      check('Both children done: Parent A may no longer join the channel', may !== true);
      const { data } = await parentA.rpc('parent_child_live', { p_student_id: S.student2 });
      check('Both children done: Parent A sees no bus position', data?.[0]?.bus_lat == null);
    }
  } finally {
    await service.from('trip_events').delete().eq('trip_id', tripId);
  }
  {
    await service.from('profiles').update({ consent_at: null }).eq('id', parentAId);
    const { data: may } = await parentA.rpc('can_listen_trip', { p_topic: topic });
    check('Without consent, Parent A may not join the live channel', may !== true);
    await service.from('profiles').update({ consent_at: new Date().toISOString() }).eq('id', parentAId);
  }
}

// ════════════════ Drawn avatars (migration 0015) ════════════════

async function avatarChecks(who: {
  tripId: string;
  parentA: Client;
  parentAId: string;
  adminA: Client;
  adminB: Client;
  driver: Client;
}): Promise<void> {
  const { tripId, parentA, parentAId, adminA, adminB, driver } = who;
  section('Drawn avatars (migration 0015)');
  const { data: driverRow } = await service.from('profiles').select('id').eq('role', 'driver').eq('school_id', IDS.schoolA).limit(1).single();
  try {
    {
      const { error } = await parentA.from('profiles').update({ avatar: 'p03' }).eq('id', parentAId);
      const { data } = await service.from('profiles').select('avatar').eq('id', parentAId).single();
      check('Parent A can pick their own avatar (parent set)', !error && data?.avatar === 'p03', error?.message);
    }
    {
      const { error } = await parentA.from('profiles').update({ avatar: 'd01' }).eq('id', parentAId);
      check('Parent A cannot pick an avatar from another set', Boolean(error), 'a driver avatar was saved on a parent');
    }
    if (driverRow) {
      await parentA.from('profiles').update({ avatar: 'd05' }).eq('id', driverRow.id);
      const { data } = await service.from('profiles').select('avatar').eq('id', driverRow.id).single();
      check('Parent A cannot change the driver’s avatar', data?.avatar !== 'd05');
    }
    {
      await adminB.from('students').update({ avatar: 'k07' }).eq('id', S.student1);
      const { data } = await service.from('students').select('avatar').eq('id', S.student1).single();
      check('Admin B cannot change a School A student’s avatar', data?.avatar !== 'k07');
      const { error } = await adminA.from('students').update({ avatar: 'k07' }).eq('id', S.student1);
      const { data: after } = await service.from('students').select('avatar').eq('id', S.student1).single();
      check('Admin A can pick a School A student’s avatar (kids set)', !error && after?.avatar === 'k07', error?.message);
    }
    {
      const { data } = await driver.from('students').select('avatar');
      check('The driver cannot read students (avatars included)', (data ?? []).length === 0);
    }
    {
      const { data, error } = await parentA.rpc('parent_bus_driver_avatar', { p_student_id: S.student1 });
      check(
        'Trip running: Parent A sees ONLY an avatar key for their bus driver',
        !error && typeof data === 'string' && /^d(0[1-9]|1[0-2])$/.test(data),
        error?.message ?? String(data),
      );
    }
    {
      const { error } = await parentA.rpc('parent_bus_driver_avatar', { p_student_id: S.student3 });
      check('Parent A cannot ask about Parent B’s child’s driver', Boolean(error));
      const { error: other } = await parentA.rpc('parent_bus_driver_avatar', { p_student_id: IDS.studentB1 });
      check('Parent A cannot ask about a School B child’s driver', Boolean(other));
    }
    {
      await driver.rpc('driver_mark_stop', { p_trip_id: tripId, p_student_id: S.student1, p_type: 'absent' });
      const { data } = await parentA.rpc('parent_bus_driver_avatar', { p_student_id: S.student1 });
      check('Child marked absent: Parent A no longer sees the driver’s avatar', data === null, String(data));
    }
  } finally {
    await service.from('trip_events').delete().eq('trip_id', tripId);
    await service.from('profiles').update({ avatar: null }).eq('id', parentAId);
    if (driverRow) await service.from('profiles').update({ avatar: null }).eq('id', driverRow.id);
    await service.from('students').update({ avatar: null }).eq('id', S.student1);
  }
}

// ════════════════ Phase 5: arrival times and phone alerts ════════════════

async function alertChecks(who: {
  tripId: string;
  parentA: Client;
  parentAId: string;
  adminB: Client;
  driver: Client;
  anon: Client;
}): Promise<void> {
  const { tripId, parentA, parentAId, adminB, driver, anon } = who;
  const keys = { p256dh: 'test-p256dh-key-not-real', auth: 'test-auth-key' };
  const endpointA = 'https://push.example.invalid/privacy-test-a';
  const endpointB = 'https://push.example.invalid/privacy-test-b';
  const { data: parentB } = await service.from('profiles').select('id').eq('role', 'parent').eq('phone', need('TEST_PARENT_B_PHONE')).single();

  section('Phone alerts (Phase 5)');
  try {
    {
      const { error } = await parentA.rpc('push_subscribe', { p_endpoint: endpointA, p_subscription: { endpoint: endpointA, keys }, p_locale: 'en' });
      const { data: row } = await service.from('push_subscriptions').select('user_id').eq('endpoint', endpointA).single();
      check('Parent A can turn on alerts for their own phone', !error && row?.user_id === parentAId, error?.message);
    }
    if (parentB) {
      await service.from('push_subscriptions').insert({ user_id: parentB.id, endpoint: endpointB, subscription: { endpoint: endpointB, keys } });
    }
    {
      // Parent A may also have a real phone turned on: every row must be theirs, and Parent B's must be hidden.
      const { data } = await parentA.from('push_subscriptions').select('endpoint, user_id');
      const rows = data ?? [];
      check(
        'Parent A sees only their own alert phones',
        rows.some((r) => r.endpoint === endpointA) && rows.every((r) => r.user_id === parentAId) && !rows.some((r) => r.endpoint === endpointB),
        `saw ${rows.length}`,
      );
      const { data: b } = await adminB.from('push_subscriptions').select('endpoint').in('endpoint', [endpointA, endpointB]);
      check('School B admin sees no parent alert phones', (b ?? []).length === 0);
    }
    if (parentB) {
      const { error } = await parentA.from('push_subscriptions').insert({ user_id: parentB.id, endpoint: 'https://push.example.invalid/fake', subscription: {} });
      check('Parent A cannot add an alert phone for another parent', Boolean(error));
    }
    {
      const { error: d } = await driver.rpc('push_subscribe', { p_endpoint: endpointA, p_subscription: { endpoint: endpointA, keys }, p_locale: 'en' });
      const { error: a } = await anon.rpc('push_subscribe', { p_endpoint: endpointA, p_subscription: { endpoint: endpointA, keys }, p_locale: 'en' });
      check('Drivers and logged-out visitors cannot turn on parent alerts', Boolean(d) && Boolean(a));
    }
    for (const [name, client] of [
      ['Parent A', parentA],
      ['School B admin', adminB],
      ['Driver', driver],
      ['Logged-out visitor', anon],
    ] as const) {
      const state = await client.rpc('trip_tick_state', { p_trip_id: tripId });
      const claim = await client.rpc('trip_claim_eta', { p_trip_id: tripId, p_every_seconds: 30 });
      const recipients = await client.rpc('trip_alert_recipients', { p_trip_id: tripId, p_student_ids: [S.student1] });
      check(`${name} cannot use the server-only trip functions`, Boolean(state.error) && Boolean(claim.error) && Boolean(recipients.error));
    }
    await seesNothing(parentA, 'Parent A', 'push_log');
    {
      // Alerts about child 1 go only to child 1's parents; alerts about Parent B's child never to Parent A.
      const { data: one } = await service.rpc('trip_alert_recipients', { p_trip_id: tripId, p_student_ids: [S.student1] });
      const { data: three } = await service.rpc('trip_alert_recipients', { p_trip_id: tripId, p_student_ids: [S.student3] });
      // The truth, read with the service key: every parent linked to child 1 (Parent A, plus any extra
      // test parent the owner linked for a phone test).
      const { data: links } = await service.from('parent_links').select('parent_id').eq('student_id', S.student1);
      const childOneParents = new Set((links ?? []).map((r) => r.parent_id));
      check(
        'Alerts about child 1 go only to child 1’s own parents (Parent A included)',
        (one ?? []).some((r) => r.parent_id === parentAId) && (one ?? []).every((r) => childOneParents.has(r.parent_id)),
        `got ${(one ?? []).map((r) => r.parent_id).join(', ')}`,
      );
      check('Alerts about Parent B’s child never go to Parent A', (three ?? []).every((r) => r.parent_id !== parentAId));
    }

    section('Arrival times (Phase 5)');
    const etaAt = new Date(Date.now() + 7 * 60_000).toISOString();
    await service.from('stop_etas').upsert([
      { trip_id: tripId, student_id: S.student1, school_id: IDS.schoolA, eta_at: etaAt, approximate: false },
      { trip_id: tripId, student_id: S.student3, school_id: IDS.schoolA, eta_at: etaAt, approximate: false },
    ]);
    {
      const { data } = await parentA.rpc('parent_child_live', { p_student_id: S.student1 });
      check('Parent A sees the arrival time at their own home', data?.[0]?.eta_at != null);
      const { data: other, error } = await parentA.rpc('parent_child_live', { p_student_id: S.student3 });
      check('Parent A cannot see the arrival time at Parent B’s home', Boolean(error) && !other?.length);
      await seesNothing(parentA, 'Parent A', 'stop_etas');
    }
    await driver.rpc('driver_mark_stop', { p_trip_id: tripId, p_student_id: S.student1, p_type: 'absent' });
    {
      const { data } = await parentA.rpc('parent_child_live', { p_student_id: S.student1 });
      check('Child 1 absent: no arrival time shown any more', data?.[0]?.eta_at == null);
    }
  } finally {
    await service.from('trip_events').delete().eq('trip_id', tripId);
    await service.from('stop_etas').delete().eq('trip_id', tripId);
    await service.from('push_subscriptions').delete().like('endpoint', 'https://push.example.invalid/%');
  }
}

/** Phase 6: the school admin "Today" dashboard shows only the admin's own school, and nobody else gets rows. */
async function todayDashboardChecks(who: {
  tripId: string;
  parentA: Client;
  adminA: Client;
  adminB: Client;
  driver: Client;
  anon: Client;
}): Promise<void> {
  const { tripId, parentA, adminA, adminB, driver, anon } = who;
  section('School admin Today dashboard (Phase 6)');
  const eventId = crypto.randomUUID();
  try {
    await driver.rpc('driver_mark_stop', { p_trip_id: tripId, p_student_id: S.student1, p_type: 'picked_up', p_event_id: eventId, ...HOME1 });
    {
      const { data, error } = await adminA.rpc('admin_today');
      const row = (data ?? []).find((r) => r.route_id === ROUTE_A);
      check(
        'School A admin sees the running trip, its progress and the bus',
        !error && row?.trip_id === tripId && row.trip_status === 'running' && row.picked_up === 1 && row.bus_lat != null,
        error?.message ?? JSON.stringify(row ?? null),
      );
    }
    {
      const { data, error } = await adminA.rpc('admin_route_today', { p_route_id: ROUTE_A });
      const first = (data ?? []).find((r) => r.student_id === S.student1);
      check(
        'School A admin sees each child’s status on the route',
        !error && (data ?? []).length === 4 && first?.last_event === 'picked_up',
        error?.message ?? `got ${data?.length} stops`,
      );
    }
    {
      const { data } = await adminB.rpc('admin_today');
      check('School B admin does not see School A’s routes or buses', (data ?? []).every((r) => r.route_id !== ROUTE_A));
      const { data: stops } = await adminB.rpc('admin_route_today', { p_route_id: ROUTE_A });
      check('School B admin cannot read School A’s stop list', (stops ?? []).length === 0, `got ${stops?.length}`);
    }
    for (const [name, client] of [
      ['Parent A', parentA],
      ['Driver', driver],
      ['Logged out', anon],
    ] as const) {
      const { data: today } = await client.rpc('admin_today');
      const { data: stops } = await client.rpc('admin_route_today', { p_route_id: ROUTE_A });
      check(`${name} gets nothing from the admin dashboard`, (today ?? []).length === 0 && (stops ?? []).length === 0);
    }
  } finally {
    await service.from('trip_events').delete().eq('id', eventId);
  }
}

main().catch((error: unknown) => {
  console.error(`\n✗ ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});

// ════════════════ Migration 0017: import from a file ════════════════

const IMPORT_TEMP_NAMES = [
  'TEST STUDENT IMPORT ONE',
  'TEST STUDENT IMPORT TWO',
  'TEST STUDENT IMPORT WRONG PARENT',
  'TEST STUDENT IMPORT NO GENDER',
  'TEST STUDENT IMPORT BAD CLASS',
];

async function importChecks(who: { adminA: Client; adminB: Client; parentA: Client; driver: Client; anon: Client }): Promise<void> {
  section('Import from a file (migration 0017)');
  const { error: missing } = await service.from('import_batches').select('id').limit(1);
  if (missing) {
    // Owner decision 2026-12-08: migration 0017 is applied after the last phase. Not a failure until then.
    console.log(`  SKIP  import tables are not in this database yet (${missing.code ?? missing.message}). Apply migration 0017.`);
    return;
  }
  let batchId: string | null = null;
  try {
    batchId = await importChecksInner(who, (id) => {
      batchId = id;
    });
  } finally {
    if (batchId) await service.from('import_batches').delete().eq('id', batchId);
    await service.from('students').delete().in('full_name', IMPORT_TEMP_NAMES);
  }
}

async function importChecksInner(
  who: { adminA: Client; adminB: Client; parentA: Client; driver: Client; anon: Client },
  remember: (batchId: string) => void,
): Promise<string | null> {
  const { adminA, adminB, parentA, driver, anon } = who;
  const parentAPhone = need('TEST_PARENT_A_PHONE');
  const parentAId = await parentIdByPhone(parentAPhone);
  const schoolBParentId = await parentIdByPhone(PARENT_B1_PHONE);
  const count = async (name: string) =>
    (await service.from('students').select('*', { count: 'exact', head: true }).eq('full_name', name)).count ?? -1;

  // Admin A starts a batch and even tries to put it in School B: the trigger keeps it in School A.
  const { data: batch, error } = await adminA
    .from('import_batches')
    .insert({ file_hash: randomBytes(32).toString('hex'), school_id: IDS.schoolB })
    .select('id, school_id')
    .single();
  check('Admin A can start an import, and it always lands in School A', !error && batch?.school_id === IDS.schoolA, error?.message);
  if (!batch) return null;
  remember(batch.id);

  const row = (rowNo: number, fullName: string, gender: 'boy' | 'girl' | null = 'boy', grade = '3') => ({
    batch_id: batch.id,
    row_no: rowNo,
    parent_phone: parentAPhone,
    parent_name: 'TEST PARENT A',
    full_name: fullName,
    gender,
    grade,
  });
  const { error: rowsError } = await adminA
    .from('import_rows')
    .insert([
      row(1, 'TEST STUDENT IMPORT ONE'),
      row(2, 'TEST STUDENT IMPORT TWO', 'girl'),
      row(3, 'TEST STUDENT IMPORT WRONG PARENT'),
      row(4, 'test student import one'),
      row(6, 'TEST STUDENT IMPORT 3'),
      row(7, 'TEST STUDENT IMPORT NO GENDER', null),
      row(8, 'TEST STUDENT IMPORT BAD CLASS', 'boy', 'X'),
    ]);
  check('Admin A can add rows to their own import', !rowsError, rowsError?.message);

  const { data: routeB } = await service
    .from('routes')
    .insert({ school_id: IDS.schoolB, name: 'Test Import Route B', type: 'morning', start_time: '07:00' })
    .select('id')
    .single();
  try {
    const { error: routeError } = await adminA.from('import_rows').insert({ ...row(5, 'TEST STUDENT IMPORT TWO'), route_id: routeB?.id ?? null });
    check('An import row cannot point at another school’s route', Boolean(routeB) && Boolean(routeError));
  } finally {
    if (routeB) await service.from('routes').delete().eq('id', routeB.id);
  }

  // Other people see and change nothing.
  const { data: bBatches } = await adminB.from('import_batches').select('id').eq('id', batch.id);
  const { data: bRows } = await adminB.from('import_rows').select('row_no').eq('batch_id', batch.id);
  check('Admin B cannot see School A’s import or its rows', (bBatches ?? []).length === 0 && (bRows ?? []).length === 0);
  const { data: bUpdate } = await adminB.from('import_batches').update({ status: 'done' }).eq('id', batch.id).select('id');
  check('Admin B cannot change School A’s import', (bUpdate ?? []).length === 0);
  const { error: bInsert } = await adminB.from('import_rows').insert(row(9, 'TEST STUDENT IMPORT TWO'));
  check('Admin B cannot add rows to School A’s import', Boolean(bInsert));
  const { error: bChunk } = await adminB.rpc('admin_import_chunk', { p_batch_id: batch.id, p_rows: [{ row_no: 1, parent_id: parentAId }] });
  check('Admin B cannot run School A’s import', Boolean(bChunk));
  for (const [name, client] of [
    ['Parent A', parentA],
    ['Driver', driver],
    ['Logged-out visitor', anon],
  ] as const) {
    await seesNothing(client, name, 'import_batches');
    await seesNothing(client, name, 'import_rows');
    const { error: e } = await client.rpc('admin_import_chunk', { p_batch_id: batch.id, p_rows: [{ row_no: 1, parent_id: parentAId }] });
    check(`${name} cannot run an import`, Boolean(e));
  }

  // A parent of another school is never linked.
  const { data: wrong } = await adminA.rpc('admin_import_chunk', { p_batch_id: batch.id, p_rows: [{ row_no: 3, parent_id: schoolBParentId }] });
  check(
    'A row with a parent of another school is not added',
    wrong?.[0]?.status === 'failed' && wrong[0].error === 'parent_mismatch' && (await count('TEST STUDENT IMPORT WRONG PARENT')) === 0,
    JSON.stringify(wrong),
  );

  // Migration 0020: a bad name and a missing gender fail only their own row.
  const { data: bad } = await adminA.rpc('admin_import_chunk', {
    p_batch_id: batch.id,
    p_rows: [
      { row_no: 6, parent_id: parentAId },
      { row_no: 7, parent_id: parentAId },
      { row_no: 8, parent_id: parentAId },
    ],
  });
  check(
    'An import row with a class that is not KG or 1–12 fails with "grade_invalid"',
    bad?.find((r) => r.row_no === 8)?.error === 'grade_invalid' && (await count('TEST STUDENT IMPORT BAD CLASS')) === 0,
    JSON.stringify(bad),
  );
  check(
    'An import row with digits in the name fails with "name_invalid"',
    bad?.find((r) => r.row_no === 6)?.error === 'name_invalid',
    JSON.stringify(bad),
  );
  check(
    'An import row without boy/girl fails with "gender_missing"',
    bad?.find((r) => r.row_no === 7)?.error === 'gender_missing' && (await count('TEST STUDENT IMPORT NO GENDER')) === 0,
    JSON.stringify(bad),
  );

  // Run the same rows twice (double click / reload): added once.
  const items = [
    { row_no: 1, parent_id: parentAId },
    { row_no: 2, parent_id: parentAId },
  ];
  const { data: first, error: firstError } = await adminA.rpc('admin_import_chunk', { p_batch_id: batch.id, p_rows: items });
  check('Admin A can add the rows', !firstError && (first ?? []).every((r) => r.status === 'done'), firstError?.message ?? JSON.stringify(first));
  const { data: again } = await adminA.rpc('admin_import_chunk', { p_batch_id: batch.id, p_rows: items });
  check(
    'Running the same rows again adds nothing',
    (await count('TEST STUDENT IMPORT ONE')) === 1 && (await count('TEST STUDENT IMPORT TWO')) === 1 && (again ?? []).every((r) => r.status === 'done'),
  );
  const { data: links } = await service.from('parent_links').select('parent_id, students!inner(full_name)').eq('students.full_name', 'TEST STUDENT IMPORT ONE');
  check('The added child is linked to its parent', (links ?? []).length === 1 && links?.[0]?.parent_id === parentAId);

  // The same child again (small letters): skipped, not a second student.
  const { data: dup } = await adminA.rpc('admin_import_chunk', { p_batch_id: batch.id, p_rows: [{ row_no: 4, parent_id: parentAId }] });
  check('The same child written again is skipped', dup?.[0]?.status === 'skipped' && (await count('TEST STUDENT IMPORT ONE')) === 1);

  const { data: done } = await service.from('import_batches').select('status').eq('id', batch.id).single();
  check('The import is marked done when no rows are left', done?.status === 'done');
  return batch.id;
}

// ════════════════ Migration 0018: "invite opened" date ════════════════

async function invitedChecks(who: { adminA: Client; adminB: Client; parentA: Client; parentAId: string; driver: Client; anon: Client }): Promise<void> {
  const { adminA, adminB, parentA, parentAId, driver, anon } = who;
  section('Invite opened date (migration 0018)');
  const { data: before, error: missing } = await service.from('profiles').select('invited_at').eq('id', parentAId).single();
  if (missing) {
    console.log(`  SKIP  invited_at is not in this database yet (${missing.code ?? missing.message}). Apply migration 0018.`);
    return;
  }
  const at = async () => (await service.from('profiles').select('invited_at').eq('id', parentAId).single()).data?.invited_at ?? null;
  try {
    await service.from('profiles').update({ invited_at: null }).eq('id', parentAId);
    const { error } = await adminA.rpc('admin_mark_invited', { p_profile_id: parentAId });
    check('Admin A can mark that they opened an invite to their parent', !error && (await at()) !== null, error?.message);
    await service.from('profiles').update({ invited_at: null }).eq('id', parentAId);
    const { error: b } = await adminB.rpc('admin_mark_invited', { p_profile_id: parentAId });
    check('Admin B cannot mark School A’s parent', Boolean(b) && (await at()) === null);
    for (const [name, client] of [
      ['Parent A', parentA],
      ['Driver', driver],
      ['Logged-out visitor', anon],
    ] as const) {
      const { error: e } = await client.rpc('admin_mark_invited', { p_profile_id: parentAId });
      check(`${name} cannot mark an invite`, Boolean(e) && (await at()) === null);
    }
    const { error: direct } = await parentA.from('profiles').update({ invited_at: new Date().toISOString() }).eq('id', parentAId).select('id');
    check('Parent A cannot write the date on their own profile', (await at()) === null, direct?.message);
    const { error: adminDirect } = await adminA.from('profiles').update({ invited_at: new Date().toISOString() }).eq('id', parentAId).select('id');
    check('Admin A cannot write the date without the function', (await at()) === null, adminDirect?.message);
  } finally {
    await service.from('profiles').update({ invited_at: before?.invited_at ?? null }).eq('id', parentAId);
  }
}

/**
 * Parent login without SMS (migration 0019, plan 2026-12-09 Phases B + D): one-time login link + PIN.
 * Uses its own temporary parent in School A (no children), deleted at the end. Parent A is never changed.
 */
async function loginLinkChecks(who: { adminA: Client; adminB: Client; parentA: Client; driver: Client; anon: Client }): Promise<void> {
  const { adminA, adminB, parentA, driver, anon } = who;
  section('Parent login link + PIN (migration 0019)');
  const { error: missing } = await service.from('login_links').select('id').limit(1);
  if (missing) {
    console.log(`  SKIP  login_links is not in this database yet (${missing.code ?? missing.message}). Apply migration 0019.`);
    return;
  }
  const PHONE = '+9647500000077';
  const NEW_PHONE = '+9647500000078';
  const WRONG = '+9647500000088';
  const PIN = '5829';
  const pepper = need('DRIVER_PIN_PEPPER');
  const token = () => randomBytes(24).toString('base64url');
  const inDays = (days: number) => new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();

  // Left-overs of a run that crashed.
  for (const phone of [PHONE, NEW_PHONE]) {
    const { data: old } = await service.rpc('server_find_auth_user', { p_email: null, p_phone: phone });
    if (old) {
      await service.from('profiles').delete().eq('id', old);
      await service.auth.admin.deleteUser(old);
    }
  }
  const { data: made, error: makeError } = await service.auth.admin.createUser({
    phone: authPhone(PHONE),
    phone_confirm: true,
    app_metadata: { kind: 'parent' },
  });
  if (makeError || !made.user) {
    check('Test link parent can be made', false, makeError?.message);
    return;
  }
  const parentId = made.user.id;
  try {
    const { error: profileError } = await service
      .from('profiles')
      .insert({ id: parentId, school_id: IDS.schoolA, full_name: 'TEST LINK PARENT', phone: PHONE, role: 'parent' });
    if (profileError) throw new Error(`test link parent profile: ${profileError.message}`);

    // ── who may make and read links ──
    const t1 = token();
    const { error: aError } = await adminA
      .from('login_links')
      .insert({ parent_id: parentId, school_id: IDS.schoolA, token_hash: hashToken(t1), expires_at: inDays(7) });
    check('Admin A can make a login link for their own parent', !aError, aError?.message);
    const callServerOnly = async (client: Client, fn: 'server_login_link_info' | 'server_login_link_check' | 'server_login_link_use') =>
      fn === 'server_login_link_info'
        ? (await client.rpc(fn, { p_token: t1, p_mark: true })).error
        : (await client.rpc(fn, { p_token: t1, p_phone: PHONE })).error;
    for (const [name, client] of [
      ['Admin B', adminB],
      ['Parent A', parentA],
      ['Driver', driver],
      ['Logged-out visitor', anon],
    ] as const) {
      const { error } = await client
        .from('login_links')
        .insert({ parent_id: parentId, school_id: IDS.schoolA, token_hash: hashToken(token()), expires_at: inDays(7) });
      check(`${name} cannot make a login link for a School A parent`, Boolean(error));
      const { data } = await client.from('login_links').select('id').eq('parent_id', parentId);
      check(`${name} cannot read School A login links`, (data ?? []).length === 0, `got ${data?.length} rows`);
    }
    for (const [name, client] of [
      ['Admin A', adminA],
      ['Admin B', adminB],
      ['Parent A', parentA],
      ['Driver', driver],
      ['Logged-out visitor', anon],
    ] as const) {
      for (const fn of ['server_login_link_info', 'server_login_link_check', 'server_login_link_use'] as const) {
        check(`${name} cannot call ${fn} (server only)`, Boolean(await callServerOnly(client, fn)));
      }
    }

    // ── what the link page shows ──
    {
      const { data, error } = await service.rpc('server_login_link_info', { p_token: t1, p_mark: false });
      const keys = Object.keys(data?.[0] ?? {}).sort().join(',');
      check('The link shows only the parent name and school (no child)', !error && keys === 'expires_at,parent_name,school_name', error?.message ?? keys);
      check('…with this parent’s own name', data?.[0]?.parent_name === 'TEST LINK PARENT');
      const { data: fake } = await service.rpc('server_login_link_info', { p_token: token(), p_mark: false });
      check('A made-up link shows nothing', (fake ?? []).length === 0);
      const { data: opened } = await service.from('login_links').select('opened_at').eq('token_hash', hashToken(t1)).single();
      check('Drawing the page does not mark the link “opened” (link previews)', opened?.opened_at === null);
      await service.rpc('server_login_link_info', { p_token: t1, p_mark: true });
      const { data: opened2 } = await service.from('login_links').select('opened_at').eq('token_hash', hashToken(t1)).single();
      check('Opening it on the phone marks it “opened”', opened2?.opened_at != null);
    }

    // ── 5 wrong phones kill a link; an expired link does nothing ──
    {
      const t2 = token();
      await service.from('login_links').insert({ parent_id: parentId, school_id: IDS.schoolA, token_hash: hashToken(t2), expires_at: inDays(7) });
      const left: number[] = [];
      for (let i = 0; i < 5; i++) {
        const { data } = await service.rpc('server_login_link_check', { p_token: t2, p_phone: WRONG });
        left.push(data ?? -1);
      }
      check('Wrong phone numbers count down: 4, 3, 2, 1, 0', left.join(',') === '4,3,2,1,0', left.join(','));
      const { error } = await service.rpc('server_login_link_check', { p_token: t2, p_phone: PHONE });
      check('After 5 wrong numbers the link is dead, even with the right number', Boolean(error));
      const { data: dead } = await service.rpc('server_login_link_info', { p_token: t2, p_mark: false });
      check('…and the dead link page shows nothing', (dead ?? []).length === 0);

      const t3 = token();
      await service.from('login_links').insert({
        parent_id: parentId,
        school_id: IDS.schoolA,
        token_hash: hashToken(t3),
        created_at: inDays(-3),
        expires_at: inDays(-1),
      });
      const { error: old } = await service.rpc('server_login_link_use', { p_token: t3, p_phone: PHONE });
      check('An expired link cannot be used', Boolean(old));
    }

    // ── the right phone uses the link once ──
    {
      const { data: wrong } = await service.rpc('server_login_link_use', { p_token: t1, p_phone: WRONG });
      check('Using the link with a wrong number gives no account', wrong === null);
      const { data: id, error } = await service.rpc('server_login_link_use', { p_token: t1, p_phone: PHONE });
      check('The right number uses the link and gets only this parent', !error && id === parentId, error?.message ?? String(id));
      const { error: again } = await service.rpc('server_login_link_use', { p_token: t1, p_phone: PHONE });
      check('The same link cannot be used a second time', Boolean(again));
    }

    // ── the PIN logs in this parent only ──
    await service.auth.admin.updateUserById(parentId, { password: deriveParentPassword(pepper, PHONE, PIN) });
    const parentClient = publicClient();
    const { data: signIn, error: signError } = await parentClient.auth.signInWithPassword({
      phone: authPhone(PHONE),
      password: deriveParentPassword(pepper, PHONE, PIN),
    });
    check('The parent logs in with phone + PIN', !signError && signIn.user?.id === parentId, signError?.message);
    {
      const { data: wrongPin } = await publicClient().auth.signInWithPassword({
        phone: authPhone(PHONE),
        password: deriveParentPassword(pepper, PHONE, '9999'),
      });
      check('A wrong PIN does not log in', !wrongPin.user);
      const parentAPhone = need('TEST_PARENT_A_PHONE');
      const { data: other } = await publicClient().auth.signInWithPassword({
        phone: authPhone(parentAPhone),
        password: deriveParentPassword(pepper, parentAPhone, PIN),
      });
      check('The same PIN cannot open another parent’s account (Parent A)', !other.user);
    }
    if (!signError) {
      const { data: kids } = await parentClient.rpc('parent_children');
      check('The new parent sees no other family’s children', (kids ?? []).length === 0, `got ${kids?.length}`);
      const { data: people } = await parentClient.from('profiles').select('id');
      check('The new parent sees only their own profile', (people ?? []).length === 1 && people?.[0]?.id === parentId, `got ${people?.length}`);
      const { data: links } = await parentClient.from('login_links').select('id');
      check('The new parent cannot read login links', (links ?? []).length === 0);
      await parentClient.from('profiles').update({ pin_set_at: inDays(-100), last_login_at: inDays(-100) }).eq('id', parentId);
      const { data: me } = await service.from('profiles').select('pin_set_at, last_login_at').eq('id', parentId).single();
      check('A parent cannot write their own “joined” / “last login” dates', me?.pin_set_at === null && me?.last_login_at === null);

      // Sync (Phase D): the admin renames the parent → the parent sees the new name.
      await adminA.from('profiles').update({ full_name: 'TEST LINK PARENT RENAMED' }).eq('id', parentId);
      const { data: mine } = await parentClient.from('profiles').select('full_name').eq('id', parentId).single();
      check('Admin A renames the parent → the parent sees the new name', mine?.full_name === 'TEST LINK PARENT RENAMED', mine?.full_name);
      await parentClient.auth.signOut();
    }

    // ── a new phone needs a new link (the PIN is tied to the phone) ──
    await service.auth.admin.updateUserById(parentId, { phone: authPhone(NEW_PHONE), phone_confirm: true });
    await service.from('profiles').update({ phone: NEW_PHONE }).eq('id', parentId);
    {
      const { data } = await publicClient().auth.signInWithPassword({
        phone: authPhone(NEW_PHONE),
        password: deriveParentPassword(pepper, NEW_PHONE, PIN),
      });
      check('After a phone change the old PIN no longer works', !data.user);
    }
  } finally {
    await service.from('login_links').delete().eq('parent_id', parentId);
    await service.from('profiles').delete().eq('id', parentId);
    await service.auth.admin.deleteUser(parentId);
  }
}

/**
 * Migration 0024 (driver navigation): positions every 3 s, the stop order the driver accepts
 * (saved on the trip, followed by the driver list and the admin list), and blocked-road reports
 * (read only by the school's own admins; drivers only through their own running trip).
 */
async function navigationChecks(who: {
  tripId: string;
  parentA: Client;
  adminA: Client;
  adminB: Client;
  driver: Client;
  anon: Client;
}): Promise<void> {
  const { tripId, parentA, adminA, adminB, driver, anon } = who;
  section('Driver navigation (migration 0024)');
  try {
    {
      // Two positions 3 s apart are both kept (the phone now sends one every 3 s).
      const base = Date.now() - 60_000;
      const send = (ms: number) =>
        driver.rpc('driver_post_position', { p_trip_id: tripId, p_lat: 36.1901, p_lng: 44.0101, p_at: new Date(base + ms).toISOString() });
      const a = await send(0);
      const b = await send(3000);
      const { count } = await service
        .from('bus_positions')
        .select('*', { count: 'exact', head: true })
        .eq('trip_id', tripId)
        .gte('at', new Date(base - 500).toISOString())
        .lte('at', new Date(base + 3500).toISOString());
      check('Two bus positions 3 s apart are both kept', !a.error && !b.error && count === 2, a.error?.message ?? b.error?.message ?? `kept ${count}`);
      await service.from('bus_positions').delete().eq('trip_id', tripId).gte('at', new Date(base - 500).toISOString()).lte('at', new Date(base + 3500).toISOString());
    }
    const planned = [S.student1, S.student2, S.student3, S.student4];
    const reversed = [...planned].reverse();
    {
      const wrong = await driver.rpc('driver_set_stop_order', { p_trip_id: tripId, p_order: [S.student1, S.student2] });
      check('A stop order that leaves children out is refused', Boolean(wrong.error?.message.includes('bad_order')), wrong.error?.message ?? 'saved');
      const foreign = await driver.rpc('driver_set_stop_order', { p_trip_id: tripId, p_order: [S.student1, S.student2, S.student3, IDS.studentB1] });
      check('A stop order with a child from another school is refused', Boolean(foreign.error), 'saved');
      const parent = await parentA.rpc('driver_set_stop_order', { p_trip_id: tripId, p_order: reversed });
      check('Parent A cannot change the stop order', Boolean(parent.error), 'saved');
      const other = await adminB.rpc('driver_set_stop_order', { p_trip_id: tripId, p_order: reversed });
      check('School B admin cannot change the stop order', Boolean(other.error), 'saved');
      const loggedOut = await anon.rpc('driver_set_stop_order', { p_trip_id: tripId, p_order: reversed });
      check('Logged-out visitor cannot change the stop order', Boolean(loggedOut.error), 'saved');
    }
    {
      const ok = await driver.rpc('driver_set_stop_order', { p_trip_id: tripId, p_order: reversed, p_saved_s: 240 });
      const { data: stops } = await driver.rpc('driver_trip_stops', { p_trip_id: tripId });
      const first = stops?.[0];
      check(
        'Driver can accept a new stop order; the stop list follows it',
        !ok.error && first?.student_id === S.student4 && first?.stop_order === 1,
        ok.error?.message ?? `first is ${first?.student_id} #${first?.stop_order}`,
      );
      const { data: trip } = await adminA.from('trips').select('stop_order, stop_order_at, stop_order_saved_s').eq('id', tripId).single();
      check(
        'School A admin sees that the driver changed the order (when, and the time saved)',
        trip?.stop_order?.[0] === S.student4 && trip?.stop_order_at != null && trip?.stop_order_saved_s === 240,
        JSON.stringify(trip),
      );
      const { data: adminList } = await adminA.rpc('admin_route_today', { p_route_id: ROUTE_A });
      check('The admin’s Today list follows the accepted order', adminList?.[0]?.student_id === S.student4, `first is ${adminList?.[0]?.student_id}`);
      const { data: otherTrips } = await adminB.from('trips').select('stop_order').eq('id', tripId);
      check('School B admin cannot see the stop order', (otherTrips ?? []).length === 0, `saw ${otherTrips?.length}`);
      const back = await driver.rpc('driver_set_stop_order', { p_trip_id: tripId, p_order: null });
      const { data: again } = await driver.rpc('driver_trip_stops', { p_trip_id: tripId });
      check('Driver can go back to the planned order', !back.error && again?.[0]?.student_id === S.student1, back.error?.message);
    }
    {
      const reported = await driver.rpc('driver_report_road', { p_trip_id: tripId, p_lat: 36.195, p_lng: 44.015, p_kind: 'blocked' });
      check('Driver can report a blocked road on their own trip', !reported.error && typeof reported.data === 'string', reported.error?.message);
      const bad = await driver.rpc('driver_report_road', { p_trip_id: tripId, p_lat: 36.195, p_lng: 44.015, p_kind: 'party' as 'blocked' });
      check('A road report of an unknown kind is refused', Boolean(bad.error));
      const { data: avoid, error } = await driver.rpc('driver_road_reports', { p_trip_id: tripId });
      check('Driver gets the blocked places of their own route', !error && (avoid ?? []).length >= 1, error?.message ?? 'none');
      const parentCall = await parentA.rpc('driver_report_road', { p_trip_id: tripId, p_lat: 36.195, p_lng: 44.015, p_kind: 'blocked' });
      check('Parent A cannot report roads', Boolean(parentCall.error), 'saved');
      const parentRead = await parentA.rpc('driver_road_reports', { p_trip_id: tripId });
      check('Parent A cannot read road reports through the driver function', Boolean(parentRead.error) || (parentRead.data ?? []).length === 0, 'got rows');
      const otherRead = await adminB.rpc('driver_road_reports', { p_trip_id: tripId });
      check('School B admin cannot read School A road reports through the driver function', Boolean(otherRead.error), 'got rows');
      await seesNothing(parentA, 'Parent A', 'road_reports');
      await seesNothing(driver, 'Driver', 'road_reports');
      await seesNothing(anon, 'Logged-out visitor', 'road_reports');
      const { data: b } = await adminB.from('road_reports').select('school_id');
      check('School B admin sees no School A road reports', (b ?? []).every((r) => r.school_id === IDS.schoolB), `saw ${b?.length}`);
      const { data: a } = await adminA.from('road_reports').select('id').eq('trip_id', tripId);
      check('School A admin sees the road report', (a ?? []).length >= 1, 'none');
      const direct = await driver.from('road_reports').insert({ trip_id: tripId, school_id: IDS.schoolA, kind: 'blocked', location: 'POINT(44 36)' });
      check('Driver cannot write road reports directly (only through the function)', Boolean(direct.error), 'inserted');
    }
  } finally {
    await service.from('road_reports').delete().eq('trip_id', tripId);
    await service.from('trips').update({ stop_order: null, stop_order_at: null, stop_order_saved_s: null }).eq('id', tripId);
  }
}
