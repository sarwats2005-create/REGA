import assert from 'node:assert/strict';
import { test } from 'node:test';
import { looksLikePhone, parentMatches } from './parent-search';

const parent = { fullName: 'Test Parent 1', phone: '+9647501234567' };

test('empty search shows everyone', () => {
  assert.equal(parentMatches(parent, '  '), true);
});

test('finds by part of the name, any case', () => {
  assert.equal(parentMatches(parent, 'parent 1'), true);
  assert.equal(parentMatches(parent, 'Parent 2'), false);
});

test('finds by phone typed the local way, with spaces or Arabic digits', () => {
  assert.equal(parentMatches(parent, '0750 123'), true);
  assert.equal(parentMatches(parent, '٠٧٥٠١٢٣٤٥٦٧'), true);
  assert.equal(parentMatches(parent, '0770'), false);
});

test('too few digits do not match every phone', () => {
  assert.equal(parentMatches({ fullName: 'A', phone: '+9647501234567' }, '07'), false);
});

test('parent without phone is found by name only', () => {
  assert.equal(parentMatches({ fullName: 'Test Parent 3', phone: null }, '0750'), false);
});

test('looksLikePhone', () => {
  assert.equal(looksLikePhone('0750 123'), true);
  assert.equal(looksLikePhone('٠٧٥٠'), true);
  assert.equal(looksLikePhone('Test Parent 1'), false);
  assert.equal(looksLikePhone('075'), false);
});
