import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toE164 } from './phone';

test('toE164 reads a local Iraqi number', () => {
  assert.equal(toE164('0750 000 0001'), '+9647500000001');
});

test('toE164 reads an international number', () => {
  assert.equal(toE164('+964 750 000 0001'), '+9647500000001');
});

test('toE164 reads Arabic-Indic digits', () => {
  assert.equal(toE164('٠٧٥٠٠٠٠٠٠٠١'), '+9647500000001');
});

test('toE164 rejects a too-short number', () => {
  assert.equal(toE164('123'), null);
});
