import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deriveDriverPassword } from './driver-credentials';
import { deriveParentPassword, parentEmail, parentLockKey } from './parent-credentials';

const PEPPER = 'x'.repeat(40);

test('hidden parent email from the phone', () => {
  assert.equal(parentEmail('+9647501234567'), 'p9647501234567@parents.rega-bus.example.com');
});

test('the password depends on phone and PIN', () => {
  const a = deriveParentPassword(PEPPER, '+9647501234567', '1234');
  assert.equal(a, deriveParentPassword(PEPPER, '+9647501234567', '1234'));
  assert.notEqual(a, deriveParentPassword(PEPPER, '+9647501234567', '1235'));
  assert.notEqual(a, deriveParentPassword(PEPPER, '+9647501234568', '1234'));
  assert.notEqual(a, deriveParentPassword('y'.repeat(40), '+9647501234567', '1234'));
});

test('a parent password is never the driver password for the same phone and PIN', () => {
  assert.notEqual(deriveParentPassword(PEPPER, '+9647501234567', '1234'), deriveDriverPassword(PEPPER, '+9647501234567', '1234'));
});

test('the PIN lock key is not the driver lock key', () => {
  assert.notEqual(parentLockKey('+9647501234567'), '+9647501234567');
});
