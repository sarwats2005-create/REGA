import { test } from 'node:test';
import assert from 'node:assert/strict';

function at<T>(list: T[], i: number): T {
  const item = list[i];
  assert.ok(item !== undefined);
  return item;
}
import { parseCsv } from './csv';
import { planImport, readGender, studentKey, type ExistingData } from './plan';

const HEADER = 'parent_phone,parent_name,student_name,gender,grade,home_lat,home_lng,address_note,route_name';
const none = (): ExistingData => ({ parentsByPhone: new Map(), studentKeys: new Set(), routes: new Map() });

function plan(lines: string[], existing: ExistingData = none()) {
  const parsed = parseCsv([HEADER, ...lines].join('\n'));
  assert.ok(parsed.ok);
  return planImport(parsed.rows, existing);
}

test('the example: 2 parents, 5 children, both with more than one child', () => {
  const p = plan([
    '0750 000 0001,TEST PARENT A,TEST STUDENT ONE,boy,1,36.19,44.01,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT TWO,girl,3,36.19,44.01,,',
    '0750 000 0002,TEST PARENT B,TEST STUDENT THREE,boy,2,,,,',
    '0750 000 0002,TEST PARENT B,TEST STUDENT FOUR,girl,4,,,,',
    '0750 000 0002,TEST PARENT B,TEST STUDENT FIVE,boy,6,,,,',
  ]);
  assert.equal(p.totals.students, 5);
  assert.equal(p.totals.parentsNew, 2);
  assert.equal(p.totals.multiChildParents, 2);
  assert.equal(p.totals.problems, 0);
  // Every new child waits for the parent to set the home (owner rule 2026-12-13).
  assert.equal(p.totals.noHome, 5);
});

test('the same phone written two ways is one parent', () => {
  const p = plan(['0750 000 0001,TEST PARENT A,TEST STUDENT ONE,boy,3,,,,', '+964 750 000 0001,TEST PARENT A,TEST STUDENT TWO,girl,3,,,,']);
  assert.equal(p.totals.parentsNew, 1);
  assert.equal(at(p.rows, 0).parentPhone, at(p.rows, 1).parentPhone);
});

test('same phone with two different parent names: both rows need a look', () => {
  const p = plan(['0750 000 0001,AHMED HASSAN,TEST STUDENT ONE,boy,3,,,,', '0750 000 0001,ALI KARIM,TEST STUDENT TWO,boy,3,,,,']);
  assert.deepEqual(
    p.rows.map((r) => r.error),
    ['review', 'review'],
  );
  assert.equal(p.totals.students, 0);
});

test('names differing only in case and spaces are the same parent, and are saved in capitals', () => {
  const p = plan(['0750 000 0001,Test  Parent A,test student one,boy,3,,,,', '0750 000 0001,test parent a,Test Student Two,girl,3,,,,']);
  assert.equal(p.totals.problems, 0);
  assert.equal(at(p.rows, 0).fullName, 'TEST STUDENT ONE');
  assert.equal(at(p.rows, 0).parentName, 'TEST PARENT A');
});

test('row errors', () => {
  const p = plan([
    '12,TEST PARENT A,TEST STUDENT ONE,boy,3,,,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT TWO,boy,3,95,44,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT THREE,boy,3,36.1,,,',
    '0750 000 0001,TEST PARENT A,,boy,3,,,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT FOUR,boy,3,,,,Unknown route',
    '0750 000 0003,,TEST STUDENT FIVE,boy,3,,,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT 6,boy,3,,,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT SEVEN,,,,,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT EIGHT,maybe,,,,,',
  ]);
  assert.deepEqual(
    p.rows.map((r) => r.error),
    ['phoneInvalid', null, null, 'nameMissing', 'routeUnknown', 'parentNameMissing', 'nameInvalid', 'genderMissing', 'genderMissing'],
  );
});

test('a name in Kurdish or Arabic letters is refused (owner rule: English capitals)', () => {
  const p = plan(['0750 000 0001,TEST PARENT A,ئارام,boy,3,,,,', '0750 000 0002,ئەحمەد,TEST STUDENT ONE,boy,3,,,,']);
  assert.deepEqual(
    p.rows.map((r) => r.error),
    ['nameInvalid', 'nameInvalid'],
  );
});

test('gender words in four languages', () => {
  assert.equal(readGender('Boy'), 'boy');
  assert.equal(readGender(' girl '), 'girl');
  assert.equal(readGender('کوڕ'), 'boy');
  assert.equal(readGender('کچ'), 'girl');
  assert.equal(readGender('بنت'), 'girl');
  assert.equal(readGender('Erkek'), 'boy');
  assert.equal(readGender('kız'), 'girl');
  assert.equal(readGender(''), null);
});

test('a row twice: the second is skipped (same name, grade, gender, parent name)', () => {
  const p = plan(['0750 000 0001,TEST PARENT A,TEST STUDENT ONE,boy,3,,,,', '0750 000 0001,TEST PARENT A,test student one,boy,3,,,,']);
  assert.deepEqual(
    p.rows.map((r) => r.status),
    ['add', 'duplicate'],
  );
  assert.equal(p.totals.students, 1);
});

test('same name but another grade or gender is a different child', () => {
  const p = plan([
    '0750 000 0001,TEST PARENT A,TEST STUDENT ONE,boy,3,,,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT ONE,boy,4,,,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT ONE,girl,3,,,,',
  ]);
  assert.deepEqual(
    p.rows.map((r) => r.status),
    ['add', 'add', 'add'],
  );
});

test('the same child under another phone with the same parent name is still a duplicate', () => {
  const p = plan(['0750 000 0001,TEST PARENT A,TEST STUDENT ONE,boy,3,,,,', '0750 000 0009,TEST PARENT A,TEST STUDENT ONE,boy,3,,,,']);
  assert.deepEqual(
    p.rows.map((r) => r.status),
    ['add', 'duplicate'],
  );
});

test('a child already in the app is skipped, the parent is reused', () => {
  const existing = none();
  existing.parentsByPhone.set('+9647500000001', { name: 'TEST PARENT A', sameSchool: true });
  existing.studentKeys.add(studentKey('TEST STUDENT ONE', '3', 'boy', 'TEST PARENT A'));
  const p = plan(['0750 000 0001,TEST PARENT A,TEST STUDENT ONE,boy,3,,,,', '0750 000 0001,,TEST STUDENT TWO,girl,3,,,,'], existing);
  assert.deepEqual(
    p.rows.map((r) => r.status),
    ['duplicate', 'add'],
  );
  assert.equal(p.totals.parentsReused, 1);
  assert.equal(p.totals.parentsNew, 0);
  assert.equal(at(p.rows, 1).parentName, 'TEST PARENT A');
});

test('a parent of another school is never reused', () => {
  const existing = none();
  existing.parentsByPhone.set('+9647500000001', { name: 'X', sameSchool: false });
  const p = plan(['0750 000 0001,TEST PARENT A,TEST STUDENT ONE,boy,3,,,,'], existing);
  assert.equal(at(p.rows, 0).error, 'phoneTaken');
});

test('a route is found by name, case ignored', () => {
  const existing = none();
  existing.routes.set('morning a', 'route-1');
  const p = plan(['0750 000 0001,TEST PARENT A,TEST STUDENT ONE,boy,3,,,,Morning A'], existing);
  assert.equal(at(p.rows, 0).routeId, 'route-1');
  assert.equal(p.totals.noRoute, 0);
});

test('home columns are ignored: only the parent sets the home (owner rule 2026-12-13)', () => {
  const p = plan(['0750 000 0001,TEST PARENT A,TEST STUDENT ONE,boy,3,٣٦.١٩,٤٤.٠١,,']);
  assert.equal(at(p.rows, 0).error, null);
  assert.equal(at(p.rows, 0).lat, null);
  assert.equal(at(p.rows, 0).lng, null);
});

test('class: 1–12 in any digits or a kindergarten word; anything else is a problem (owner 2026-12-12)', () => {
  const p = plan([
    '0750 000 0001,TEST PARENT A,TEST STUDENT ONE,boy,٣,,,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT TWO,boy,۱۲,,,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT THREE,boy,07,,,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT FOUR,boy,KG,,,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT FIVE,boy,باخچە,,,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT SIX,girl,Anaokulu,,,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT SEVEN,girl,0,,,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT EIGHT,girl,13,,,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT NINE,girl,3A,,,,',
    '0750 000 0001,TEST PARENT A,TEST STUDENT TEN,girl,,,,,',
  ]);
  assert.deepEqual(
    p.rows.map((r) => r.grade),
    ['3', '12', '7', 'KG', 'KG', 'KG', '0', '13', '3A', ''],
  );
  assert.deepEqual(
    p.rows.map((r) => r.error),
    [null, null, null, null, null, null, 'gradeInvalid', 'gradeInvalid', 'gradeInvalid', 'gradeInvalid'],
  );
});

test('an old file without the gender column still opens; its rows ask for the gender', () => {
  const parsed = parseCsv(['parent_phone,parent_name,student_name', '0750 000 0001,TEST PARENT A,TEST STUDENT ONE'].join('\n'));
  assert.ok(parsed.ok);
  assert.equal(at(planImport(parsed.rows, none()).rows, 0).error, 'genderMissing');
});
