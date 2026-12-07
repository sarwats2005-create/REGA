// Fixed ids for the FAKE test data, shared by the seed and the privacy test.
// Never put real children's names or homes here.

export const IDS = {
  schoolA: '00000000-0000-4000-a000-000000000001',
  schoolB: '00000000-0000-4000-a000-000000000002',
  busA: '00000000-0000-4000-b000-000000000001',
  busB: '00000000-0000-4000-b000-000000000002',
  routeA: '00000000-0000-4000-c000-000000000001',
  student1: '00000000-0000-4000-d000-000000000001',
  student2: '00000000-0000-4000-d000-000000000002',
  student3: '00000000-0000-4000-d000-000000000003',
  student4: '00000000-0000-4000-d000-000000000004',
  studentB1: '00000000-0000-4000-d000-000000000101',
} as const;

export const EMAILS = {
  owner: 'owner@example.com',
  adminA: 'admin.a@example.com',
  adminB: 'admin.b@example.com',
} as const;

/** Homes in Erbil (School A) and Sulaymaniyah (School B). [lng, lat] */
export const STUDENTS = [
  { id: IDS.student1, school: IDS.schoolA, name: 'Test Student 1', grade: '3', home: [44.0105, 36.2012], note: 'Test home 1 · blue gate' },
  { id: IDS.student2, school: IDS.schoolA, name: 'Test Student 2', grade: '5', home: [44.0221, 36.1965], note: 'Test home 2 · next to the bakery' },
  { id: IDS.student3, school: IDS.schoolA, name: 'Test Student 3', grade: '2', home: [44.0318, 36.1893], note: 'Test home 3 · white building, 2nd floor' },
  { id: IDS.student4, school: IDS.schoolA, name: 'Test Student 4', grade: '4', home: [44.015, 36.182], note: 'Test home 4 · corner house' },
  { id: IDS.studentB1, school: IDS.schoolB, name: 'Test Student B1', grade: '1', home: [45.437, 35.5613], note: 'School B test home' },
] as const;

/** Parent A → students 1 and 2.  Parent B → students 3 and 4.  Parent B1 (School B) → student B1. */
export const PARENT_A_CHILDREN = [IDS.student1, IDS.student2] as const;
export const PARENT_B_CHILDREN = [IDS.student3, IDS.student4] as const;
export const PARENT_B1_CHILDREN = [IDS.studentB1] as const;

/** School B's fake parent (every student needs a parent, migration 0014). No SMS login is needed for it. */
export const PARENT_B1_PHONE = '+9647500000021';

export function toWkt([lng, lat]: readonly [number, number]): string {
  return `SRID=4326;POINT(${lng} ${lat})`;
}

/** Today's date in Baghdad as YYYY-MM-DD (same as the database's today_baghdad()). */
export function todayBaghdad(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date());
}
