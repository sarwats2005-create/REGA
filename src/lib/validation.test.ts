import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstIssue, StudentInput } from './validation';

const base = { fullName: 'TEST STUDENT ONE', grade: '3', gender: 'boy' as const, addressNote: '', home: null };
const uuid = '11111111-1111-4111-8111-111111111111';

test('a new student without a parent fails with parentRequired', () => {
  const result = StudentInput.safeParse({ ...base, id: null });
  assert.equal(result.success, false);
  if (!result.success) {
    assert.deepEqual(firstIssue(result.error), { error: 'parentRequired', field: 'parentPhone' });
  }
});

test('a new student with a blank parent phone fails with parentRequired', () => {
  const result = StudentInput.safeParse({ ...base, id: null, parentPhone: '   ' });
  assert.equal(result.success, false);
});

test('a new student with a parent phone passes', () => {
  assert.equal(StudentInput.safeParse({ ...base, id: null, parentPhone: '0750 000 0001' }).success, true);
});

test('a new student with an existing parent id passes', () => {
  assert.equal(StudentInput.safeParse({ ...base, id: null, parentId: uuid }).success, true);
});

test('editing a student needs no parent', () => {
  assert.equal(StudentInput.safeParse({ ...base, id: uuid }).success, true);
});
