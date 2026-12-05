// PRIVACY TEST: logs in as real users (with the public key, like the app does) and tries to
// read things they must NOT see. Every line must say PASS.  Run:  npm run test:privacy
//
// Needs: npm run seed first, and the 2 test phone numbers added in Supabase (README step 5).
import { createHash, randomBytes } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { deriveDriverPassword, driverEmail } from '../src/lib/auth/driver-credentials';
import type { Database } from '../src/types/database';
import { loadEnv, need } from './lib/env';
import { EMAILS, IDS, PARENT_A_CHILDREN, todayBaghdad } from './lib/test-data';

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

async function main(): Promise<void> {
  console.log('Rêga Bus privacy test (fake test data only)');
  const today = todayBaghdad();

  // Clean any old test trip for today.
  await service.from('trips').delete().eq('route_id', IDS.routeA).eq('trip_date', today);

  const parentA = await loginParent(need('TEST_PARENT_A_PHONE'));
  const adminB = await loginStaff(EMAILS.adminB);
  const driverPhone = process.env.SEED_DRIVER_PHONE ?? '+9647500000010';
  const driver = await loginWithPassword(
    driverEmail(driverPhone),
    deriveDriverPassword(need('DRIVER_PIN_PEPPER'), driverPhone, process.env.SEED_DRIVER_PIN ?? '1234'),
  );
  const anon = publicClient();

  let tripId: string | null = null;
  try {
    // ════════════════ 1. No trip running ════════════════
    section('Parent A, no trip running');
    for (const table of ['students', 'route_stops', 'buses', 'routes', 'trips', 'trip_events', 'bus_positions', 'stop_etas'] as const) {
      await seesNothing(parentA.client, 'Parent A', table);
    }
    {
      const { data } = await parentA.client.from('profiles').select('id');
      check('Parent A sees only their own profile', (data ?? []).length === 1 && data?.[0]?.id === parentA.userId, `got ${data?.length} rows`);
    }
    {
      const { data } = await parentA.client.from('parent_links').select('parent_id, student_id');
      const rows = data ?? [];
      check('Parent A sees only their own child links', rows.length === 2 && rows.every((r) => r.parent_id === parentA.userId), `got ${rows.length}`);
    }
    {
      const { data, error } = await parentA.client.rpc('parent_children');
      const ids = new Set((data ?? []).map((r) => r.student_id));
      const onlyOwn = [...ids].every((id) => (PARENT_A_CHILDREN as readonly string[]).includes(id));
      check('parent_children() returns only Parent A’s 2 children', !error && onlyOwn && ids.size === 2, error?.message ?? `got ${[...ids].join(', ')}`);
    }
    {
      const { data, error } = await parentA.client.rpc('parent_child_live', { p_student_id: IDS.student3 });
      check('Parent A cannot open Parent B’s child (student 3)', Boolean(error) && !data?.length, 'function returned data');
    }
    {
      const { data, error } = await parentA.client.rpc('parent_child_live', { p_student_id: IDS.studentB1 });
      check('Parent A cannot open a School B child', Boolean(error) && !data?.length, 'function returned data');
    }
    {
      const { data, error } = await parentA.client.rpc('parent_child_live', { p_student_id: IDS.student1 });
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
      await adminB.from('students').update({ full_name: 'Changed by School B' }).eq('id', IDS.student1);
      const { data: after } = await service.from('students').select('full_name').eq('id', IDS.student1).single();
      check('Admin B cannot change a School A student', after?.full_name === 'Test Student 1', `name is now ${after?.full_name}`);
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
      const { data, error } = await driver.rpc('driver_start_trip', { p_route_id: IDS.routeA });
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
    {
      // Phase 3: a tap sent twice (offline retry) is saved once; only the trip's driver can mark stops.
      const eventId = crypto.randomUUID();
      const args = { p_trip_id: tripId, p_student_id: IDS.student1, p_type: 'picked_up' as const, p_event_id: eventId };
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
      const { data, error } = await parentA.client.rpc('driver_trip_stops', { p_trip_id: tripId });
      check('Parent A cannot read the driver’s stop list', Boolean(error) || (data ?? []).length === 0, `got ${data?.length} stops`);
    }
    {
      const { data, error } = await parentA.client.rpc('parent_child_live', { p_student_id: IDS.student1 });
      check('Parent A sees the bus while the trip runs', !error && data?.[0]?.bus_lat != null, error?.message ?? 'no position');
    }
    await seesNothing(parentA.client, 'Parent A (during trip)', 'bus_positions');
    {
      const { data: a } = await parentA.client.rpc('can_listen_trip', { p_topic: `trip:${tripId}` });
      const { data: b } = await adminB.rpc('can_listen_trip', { p_topic: `trip:${tripId}` });
      check('Parent A may join the live bus channel', a === true);
      check('School B admin may NOT join School A’s live bus channel', b !== true);
    }
    {
      const { error } = await adminB.rpc('driver_post_position', { p_trip_id: tripId, p_lat: 1, p_lng: 1 });
      check('School B admin cannot send fake bus positions', Boolean(error));
    }

    // ════════════════ 3. Trip finished ════════════════
    section('Trip finished');
    {
      const { error } = await driver.rpc('driver_end_trip', { p_trip_id: tripId });
      check('Driver can end the trip', !error, error?.message);
      const { data } = await parentA.client.rpc('parent_child_live', { p_student_id: IDS.student1 });
      check('Parent A sees NO bus position after the trip ends', data?.[0]?.bus_lat == null, 'bus position was returned');
      const { data: listen } = await parentA.client.rpc('can_listen_trip', { p_topic: `trip:${tripId}` });
      check('Parent A may no longer join the live channel', listen !== true);
    }
  } finally {
    if (tripId) await service.from('trips').delete().eq('id', tripId);
  }

  console.log(failures === 0 ? '\n✓ ALL PRIVACY CHECKS PASSED\n' : `\n✗ ${failures} PRIVACY CHECK(S) FAILED. Do not go live.\n`);
  process.exit(failures === 0 ? 0 : 1);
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
    const { data, error } = await adminA.from('students_admin').select('id, home_lat').eq('id', IDS.student1).maybeSingle();
    check('Admin A sees their own student’s home pin', !error && data?.home_lat != null, error?.message);
  }

  section('Stop order (Phase 2)');
  const order = [IDS.student1, IDS.student2, IDS.student3, IDS.student4];
  {
    const { error } = await adminB.rpc('admin_set_route_stops', { p_route_id: IDS.routeA, p_student_ids: [IDS.studentB1] });
    const { count } = await service.from('route_stops').select('*', { count: 'exact', head: true }).eq('route_id', IDS.routeA);
    check('Admin B cannot change School A’s route stops', Boolean(error) && count === 4, error?.message ?? `stops now ${count}`);
  }
  for (const [name, client] of [
    ['Parent A', parentA],
    ['Driver', driver],
    ['Logged-out visitor', anon],
  ] as const) {
    const { error } = await client.rpc('admin_set_route_stops', { p_route_id: IDS.routeA, p_student_ids: order });
    check(`${name} cannot change route stops`, Boolean(error));
  }
  {
    const { error } = await adminA.rpc('admin_set_route_stops', { p_route_id: IDS.routeA, p_student_ids: [IDS.student1, IDS.studentB1] });
    check('Admin A cannot put a School B child on a route', Boolean(error));
    const { data, error: okError } = await adminA.rpc('admin_set_route_stops', { p_route_id: IDS.routeA, p_student_ids: order });
    check('Admin A can save their own route’s stop order', !okError && data === 4, okError?.message);
  }

  section('One-time location link (Phase 2)');
  // A throw-away test student (fake) so real test homes are not touched.
  const { data: temp, error: tempError } = await service
    .from('students')
    .insert({ school_id: IDS.schoolA, full_name: 'Test Student Link', grade: '1' })
    .select('id')
    .single();
  if (tempError || !temp) throw new Error(`Could not make the link test student: ${tempError?.message}`);
  try {
    {
      const { error } = await adminB.from('location_tokens').insert({
        student_id: temp.id,
        school_id: IDS.schoolB,
        token_hash: hashToken(randomBytes(24).toString('base64url')),
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
      });
      check('Admin B cannot make a link for a School A child', Boolean(error));
    }
    {
      const { error } = await parentA.from('location_tokens').insert({
        student_id: temp.id,
        school_id: IDS.schoolA,
        token_hash: hashToken(randomBytes(24).toString('base64url')),
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
      });
      check('Parent A cannot make location links', Boolean(error));
    }
    {
      const { data, error } = await anon.rpc('location_link_info', { p_token: randomBytes(24).toString('base64url') });
      check('A made-up link shows nothing', !error && (data ?? []).length === 0, error?.message);
      const { error: saveError } = await anon.rpc('location_link_save', { p_token: randomBytes(24).toString('base64url'), p_lat: 36.2, p_lng: 44.0 });
      check('A made-up link cannot save a home', Boolean(saveError));
    }
    {
      const old = randomBytes(24).toString('base64url');
      await service.from('location_tokens').insert({
        student_id: temp.id,
        school_id: IDS.schoolA,
        token_hash: hashToken(old),
        created_at: new Date(Date.now() - 2 * 86400_000).toISOString(),
        expires_at: new Date(Date.now() - 86400_000).toISOString(),
      });
      const { data } = await anon.rpc('location_link_info', { p_token: old });
      check('An expired link shows nothing', (data ?? []).length === 0);
    }
    const token = randomBytes(24).toString('base64url');
    {
      const { error } = await adminA.from('location_tokens').insert({
        student_id: temp.id,
        school_id: IDS.schoolA,
        token_hash: hashToken(token),
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
      });
      check('Admin A can make a location link for their student', !error, error?.message);
    }
    {
      const { data, error } = await anon.rpc('location_link_info', { p_token: token });
      const row = data?.[0];
      const keys = row ? Object.keys(row).sort().join(',') : '';
      check('The link shows the child name and school only (no location)', !error && keys === 'expires_at,has_home,school_name,student_name', error?.message ?? keys);
    }
    {
      const { error } = await anon.rpc('location_link_save', { p_token: token, p_lat: 36.205, p_lng: 44.02 });
      check('The parent can save the home once with the link', !error, error?.message);
      const { error: again } = await anon.rpc('location_link_save', { p_token: token, p_lat: 1, p_lng: 1 });
      check('The same link cannot be used a second time', Boolean(again));
      const { data: saved } = await adminA.from('students_admin').select('home_lat, home_set_by').eq('id', temp.id).single();
      check('The saved home is the parent’s, marked “set by parent”', saved?.home_set_by === 'parent' && Math.abs((saved?.home_lat ?? 0) - 36.205) < 1e-6);
    }
    {
      const { data, error } = await anon.rpc('server_find_auth_user', { p_email: EMAILS.owner, p_phone: null });
      check('Logged-out visitor cannot look up logins', Boolean(error) && !data);
      const { data: b, error: bError } = await adminB.rpc('server_find_auth_user', { p_email: EMAILS.owner, p_phone: null });
      check('School admins cannot look up logins', Boolean(bError) && !b);
    }
  } finally {
    await service.from('students').delete().eq('id', temp.id);
  }
}

main().catch((error: unknown) => {
  console.error(`\n✗ ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
