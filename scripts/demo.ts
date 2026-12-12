// DEMO: a pretend school bus, to watch the app live or show it to a school. Test School A only.
// The 20 children have MADE-UP names (no real children). Homes lie on real Erbil streets.
//
//   npm run demo            → (re)creates the demo route, then the bus drives it live (~25 min)
//   npm run demo -- clean   → removes the demo route, children and trips
//
// The bus sends its position every 5 s, waits at each home, marks the child picked up (2 are absent),
// and asks the live site for arrival times + alerts every 15 s, exactly like the driver's phone.
import { createClient } from '@supabase/supabase-js';
import { deriveDriverPassword, driverEmail } from '../src/lib/auth/driver-credentials';
import type { Database } from '../src/types/database';
import { loadEnv, need } from './lib/env';
import { assertFakeDataOnly } from './lib/guard';
import { IDS } from './lib/test-data';

loadEnv();

type LngLat = [number, number];

const URL = need('NEXT_PUBLIC_SUPABASE_URL');
const ANON = need('NEXT_PUBLIC_SUPABASE_ANON_KEY');
const APP = process.env.DEMO_APP_URL ?? 'https://rega-bus.vercel.app';
const service = createClient<Database>(URL, need('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

const ROUTE_ID = '00000000-0000-4000-c000-0000000000d1';
const studentId = (i: number) => `00000000-0000-4000-e000-${String(i + 1).padStart(12, '0')}`;
/** Stops (1-based) that belong to Parent A (the owner's phone), and stops where the child is absent. */
const PARENT_A_STOPS = [9, 16];
const ABSENT_STOPS = [4, 13];
const SPEED_KMH = 40;
const STEP_MS = 5000;
const WAIT_AT_STOP_MS = 20_000;
const TICK_MS = 15_000;

// Made-up names (first name + father's name), not real children. UPPERCASE English letters only
// (name rule, migration 0020). Even places are boys, odd places girls.
const NAMES = [
  'ARAS KARIM', 'REZAN OMAR', 'HEMIN AHMAD', 'LAVIN SARDAR', 'DIYAR JAMAL',
  'ZHINO REZA', 'KARWAN FARHAD', 'SHILAN AZAD', 'AKAR HASAN', 'VIAN SALAR',
  'ROZHGAR NAWZAD', 'HALALA KAMARAN', 'AYAZ SHERZAD', 'DANIA BAKHTYAR', 'SARWAR IDRIS',
  'RASTI HAWRE', 'AWER KOSRAT', 'NIAN BESTON', 'ZANA QADIR', 'TARA REBWAR',
];
const NOTES = [
  'دەرگای شین', 'نزیک نانەواخانە', 'خانووی گۆشە', 'تەنیشت مزگەوت', 'باڵەخانەی سپی، نهۆمی دووەم',
  'دەرگای ڕەش', 'بەرامبەر پارک', 'نزیک دەرمانخانە', 'دەرگای سەوز', 'تەنیشت سوپەرمارکێت',
];

// Depot → through several neighbourhoods → the school, on real roads.
const WAYPOINTS: LngLat[] = [
  [43.993, 36.2135],
  [44.006, 36.205],
  [44.024, 36.1985],
  [44.03, 36.186],
  [44.012, 36.178],
  [44.0, 36.188],
];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function meters(a: LngLat, b: LngLat): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

function bearing(a: LngLat, b: LngLat): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
  const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1])) - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** The road line through the waypoints (OpenRouteService), or straight lines if it is not available. */
async function roadLine(): Promise<LngLat[]> {
  const key = process.env.ORS_API_KEY;
  if (key) {
    try {
      const response = await fetch('https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson', {
        method: 'POST',
        headers: { Authorization: key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ coordinates: WAYPOINTS, radiuses: WAYPOINTS.map(() => 1000) }),
        signal: AbortSignal.timeout(15_000),
      });
      const json = (await response.json()) as { features?: { geometry?: { coordinates?: LngLat[] } }[] };
      const line = json.features?.[0]?.geometry?.coordinates;
      if (response.ok && line && line.length > 1) return line;
    } catch {
      // fall back below
    }
  }
  console.log('  (road data not available: the bus drives in straight lines)');
  return WAYPOINTS;
}

/** A point `distance` metres along the line. */
function pointAt(line: LngLat[], cumulative: number[], distance: number): { point: LngLat; heading: number } {
  for (let i = 1; i < line.length; i += 1) {
    const end = cumulative[i] ?? 0;
    const start = cumulative[i - 1] ?? 0;
    const a = line[i - 1];
    const b = line[i];
    if (a && b && distance <= end) {
      const k = end > start ? (distance - start) / (end - start) : 0;
      return { point: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], heading: bearing(a, b) };
    }
  }
  const last = line[line.length - 1] ?? WAYPOINTS[0] ?? [44, 36.19];
  return { point: last, heading: 0 };
}

async function profileId(role: 'driver' | 'parent', phone: string): Promise<string> {
  const { data, error } = await service.from('profiles').select('id').eq('role', role).eq('phone', phone).single();
  if (error || !data) throw new Error(`No ${role} with phone ${phone}. Did you run npm run seed?`);
  return data.id;
}

async function clean(): Promise<void> {
  await service.from('routes').delete().eq('id', ROUTE_ID);
  await service.from('students').delete().in('id', NAMES.map((_, i) => studentId(i)));
  console.log('✓ Demo route, children and trips removed.');
}

async function setup(line: LngLat[], cumulative: number[]): Promise<number[]> {
  const driverId = await profileId('driver', process.env.SEED_DRIVER_PHONE ?? '+9647500000010');
  const parentId = await profileId('parent', need('TEST_PARENT_A_PHONE'));
  // Every child needs a parent (migration 0014): the other demo children belong to Test Parent B.
  const otherParentId = await profileId('parent', need('TEST_PARENT_B_PHONE'));
  await clean();

  const total = cumulative[cumulative.length - 1] ?? 0;
  const stopDistances = NAMES.map((_, i) => (total * (i + 1)) / (NAMES.length + 1));
  const students = NAMES.map((name, i) => {
    const [lng, lat] = pointAt(line, cumulative, stopDistances[i] ?? 0).point;
    return {
      id: studentId(i),
      name,
      grade: String((i % 6) + 1),
      lat,
      lng,
      note: NOTES[i % NOTES.length] ?? '',
      gender: i % 2 === 0 ? ('boy' as const) : ('girl' as const),
      parent: PARENT_A_STOPS.includes(i + 1) ? parentId : otherParentId,
    };
  });
  const startTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baghdad', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());

  // Each child is saved together with its parent (one database transaction per child).
  for (const s of students) {
    const { error } = await service.rpc('server_upsert_student', {
      p_id: s.id,
      p_school_id: IDS.schoolA,
      p_full_name: s.name,
      p_grade: s.grade,
      p_gender: s.gender,
      p_address_note: s.note,
      p_lat: s.lat,
      p_lng: s.lng,
      p_parent_id: s.parent,
    });
    if (error) throw new Error(`Setup failed (${s.name}): ${error.message}`);
  }

  const steps = [
    await service.from('routes').insert({
      id: ROUTE_ID,
      school_id: IDS.schoolA,
      name: 'هێڵی نموونەی بەیانی',
      type: 'morning',
      bus_id: IDS.busA,
      driver_id: driverId,
      start_time: startTime,
    }),
    await service
      .from('route_stops')
      .insert(students.map((s, i) => ({ route_id: ROUTE_ID, student_id: s.id, school_id: IDS.schoolA, stop_order: i + 1 }))),
  ];
  const failed = steps.find((s) => s.error);
  if (failed?.error) throw new Error(`Setup failed: ${failed.error.message}`);
  console.log(`✓ Demo route ready: ${NAMES.length} children, ${(total / 1000).toFixed(1)} km of road.`);
  console.log(`  Your parent account has: ${PARENT_A_STOPS.map((s) => `${NAMES[s - 1]} (stop ${s})`).join(', ')}`);
  return stopDistances;
}

async function run(): Promise<void> {
  const line = await roadLine();
  const cumulative = line.map(() => 0);
  for (let i = 1; i < line.length; i += 1) {
    const a = line[i - 1];
    const b = line[i];
    cumulative[i] = (cumulative[i - 1] ?? 0) + (a && b ? meters(a, b) : 0);
  }
  const total = cumulative[cumulative.length - 1] ?? 0;
  const stops = await setup(line, cumulative);

  const driver = createClient<Database>(URL, ANON, { auth: { persistSession: false, autoRefreshToken: true } });
  const phone = process.env.SEED_DRIVER_PHONE ?? '+9647500000010';
  const login = await driver.auth.signInWithPassword({
    email: driverEmail(phone),
    password: deriveDriverPassword(need('DRIVER_PIN_PEPPER'), phone, process.env.SEED_DRIVER_PIN ?? '1234'),
  });
  if (login.error) throw new Error(`Driver login failed: ${login.error.message}`);
  const { data: tripId, error } = await driver.rpc('driver_start_trip', { p_route_id: ROUTE_ID });
  if (error || !tripId) throw new Error(`Could not start the trip: ${error?.message}`);
  console.log(`\n🚌 Trip started. Open the app as a parent (or admin) and watch. Press Ctrl+C to stop.\n`);

  let stopped = false;
  process.on('SIGINT', () => {
    stopped = true;
  });

  const tick = async () => {
    const { data } = await driver.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return;
    await fetch(`${APP}/api/trips/${tripId}/tick`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  };
  const ticker = setInterval(() => void tick(), TICK_MS);
  const post = async (distance: number, speed: number) => {
    const { point, heading } = pointAt(line, cumulative, distance);
    const { error: postError } = await driver.rpc('driver_post_position', {
      p_trip_id: tripId,
      p_lat: point[1],
      p_lng: point[0],
      p_speed: speed,
      p_heading: heading,
      p_accuracy: 8,
    });
    if (postError) console.log(`  ! position not saved: ${postError.message}`);
  };

  const stepMeters = ((SPEED_KMH * 1000) / 3600) * (STEP_MS / 1000);
  let distance = 0;
  let next = 0;
  void tick();
  while (!stopped && distance < total) {
    const stopAt = stops[next];
    if (stopAt !== undefined && distance + stepMeters >= stopAt) {
      distance = stopAt;
      const number = next + 1;
      const absent = ABSENT_STOPS.includes(number);
      await post(distance, 0);
      if (!absent) await sleep(WAIT_AT_STOP_MS);
      await driver.rpc('driver_mark_stop', {
        p_trip_id: tripId,
        p_student_id: studentId(next),
        p_type: absent ? 'absent' : 'picked_up',
      });
      const yours = PARENT_A_STOPS.includes(number) ? '  ← your child' : '';
      console.log(`  Stop ${number}/${NAMES.length}  ${NAMES[next]}  ${absent ? 'absent' : 'picked up'}${yours}`);
      next += 1;
      void tick();
      await sleep(STEP_MS);
      continue;
    }
    distance = Math.min(total, distance + stepMeters);
    await post(distance, (SPEED_KMH * 1000) / 3600);
    await sleep(STEP_MS);
  }

  clearInterval(ticker);
  await driver.rpc('driver_end_trip', { p_trip_id: tripId });
  console.log(stopped ? '\nStopped: trip ended.' : '\n🏫 Arrived at school. Trip ended.');
  console.log('Run "npm run demo" again for another trip, or "npm run demo -- clean" to remove the demo.');
  process.exit(0);
}

const command = process.argv[2];
assertFakeDataOnly(service, 'Demo')
  .then(() => (command === 'clean' ? clean() : run()))
  .catch((e: unknown) => {
  console.error(`\n✗ ${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
});
