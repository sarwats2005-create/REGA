import { test } from 'node:test';
import assert from 'node:assert/strict';

function at<T>(list: T[], i: number): T {
  const item = list[i];
  assert.ok(item !== undefined);
  return item;
}
import { parseCsv } from './csv';
import { planImport, studentKey, type ExistingData } from './plan';

const HEADER = 'parent_phone,parent_name,student_name,grade,home_lat,home_lng,address_note,route_name';
const none = (): ExistingData => ({ parentsByPhone: new Map(), studentKeys: new Set(), routes: new Map() });

function plan(lines: string[], existing: ExistingData = none()) {
  const parsed = parseCsv([HEADER, ...lines].join('\n'));
  assert.ok(parsed.ok);
  return planImport(parsed.rows, existing);
}

test('the example: 2 parents, 5 children, both with more than one child', () => {
  const p = plan([
    '0750 000 0001,Test Parent A,Test Student 1,1,36.19,44.01,,',
    '0750 000 0001,Test Parent A,Test Student 2,3,36.19,44.01,,',
    '0750 000 0002,Test Parent B,Test Student 3,2,,,,',
    '0750 000 0002,Test Parent B,Test Student 4,4,,,,',
    '0750 000 0002,Test Parent B,Test Student 5,6,,,,',
  ]);
  assert.equal(p.totals.students, 5);
  assert.equal(p.totals.parentsNew, 2);
  assert.equal(p.totals.multiChildParents, 2);
  assert.equal(p.totals.problems, 0);
  assert.equal(p.totals.noHome, 3);
});

test('the same phone written two ways is one parent', () => {
  const p = plan(['0750 000 0001,Test Parent A,Test Student 1,,,,,', '+964 750 000 0001,Test Parent A,Test Student 2,,,,,']);
  assert.equal(p.totals.parentsNew, 1);
  assert.equal(at(p.rows, 0).parentPhone, at(p.rows, 1).parentPhone);
});

test('same phone with two different parent names: both rows need a look', () => {
  const p = plan(['0750 000 0001,Ahmed Hassan,Test Student 1,,,,,', '0750 000 0001,Ali Karim,Test Student 2,,,,,']);
  assert.deepEqual(
    p.rows.map((r) => r.error),
    ['review', 'review'],
  );
  assert.equal(p.totals.students, 0);
});

test('names differing only in case and spaces are the same parent', () => {
  const p = plan(['0750 000 0001,Test  Parent A,Test Student 1,,,,,', '0750 000 0001,test parent a,Test Student 2,,,,,']);
  assert.equal(p.totals.problems, 0);
});

test('row errors', () => {
  const p = plan([
    '12,Test Parent A,Test Student 1,,,,,',
    '0750 000 0001,Test Parent A,Test Student 2,,95,44,,',
    '0750 000 0001,Test Parent A,Test Student 3,,36.1,,,',
    '0750 000 0001,Test Parent A,,,,,,',
    '0750 000 0001,Test Parent A,Test Student 4,,,,,Unknown route',
    '0750 000 0003,,Test Student 5,,,,,',
  ]);
  assert.deepEqual(
    p.rows.map((r) => r.error),
    ['phoneInvalid', 'homeInvalid', 'homeInvalid', 'nameMissing', 'routeUnknown', 'parentNameMissing'],
  );
});

test('a row twice: the second is skipped', () => {
  const p = plan(['0750 000 0001,Test Parent A,Test Student 1,,,,,', '0750 000 0001,Test Parent A,test student 1,,,,,']);
  assert.deepEqual(
    p.rows.map((r) => r.status),
    ['add', 'duplicate'],
  );
  assert.equal(p.totals.students, 1);
});

test('a child already in the app is skipped, the parent is reused', () => {
  const existing = none();
  existing.parentsByPhone.set('+9647500000001', { name: 'Test Parent A', sameSchool: true });
  existing.studentKeys.add(studentKey('+9647500000001', 'Test Student 1'));
  const p = plan(['0750 000 0001,Test Parent A,Test Student 1,,,,,', '0750 000 0001,,Test Student 2,,,,,'], existing);
  assert.deepEqual(
    p.rows.map((r) => r.status),
    ['duplicate', 'add'],
  );
  assert.equal(p.totals.parentsReused, 1);
  assert.equal(p.totals.parentsNew, 0);
  assert.equal(at(p.rows, 1).parentName, 'Test Parent A');
});

test('a parent of another school is never reused', () => {
  const existing = none();
  existing.parentsByPhone.set('+9647500000001', { name: 'X', sameSchool: false });
  const p = plan(['0750 000 0001,Test Parent A,Test Student 1,,,,,'], existing);
  assert.equal(at(p.rows, 0).error, 'phoneTaken');
});

test('a route is found by name, case ignored', () => {
  const existing = none();
  existing.routes.set('morning a', 'route-1');
  const p = plan(['0750 000 0001,Test Parent A,Test Student 1,,,,,Morning A'], existing);
  assert.equal(at(p.rows, 0).routeId, 'route-1');
  assert.equal(p.totals.noRoute, 0);
});

test('Arabic digits in the home location are read', () => {
  const p = plan(['0750 000 0001,Test Parent A,Test Student 1,,٣٦.١٩,٤٤.٠١,,']);
  assert.equal(at(p.rows, 0).lat, 36.19);
  assert.equal(at(p.rows, 0).lng, 44.01);
});
