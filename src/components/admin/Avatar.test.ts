import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initials } from './Avatar';

test('initials: first letter of the first and last word', () => {
  assert.equal(initials('Test Student 1'), 'T1');
  assert.equal(initials('  '), '?');
  assert.equal(initials('ئاری'), 'ئ');
});
