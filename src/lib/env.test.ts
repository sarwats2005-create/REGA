import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanEnv } from './env';

test('cleanEnv removes a BOM mark and spaces copied with a value', () => {
  assert.equal(cleanEnv('﻿https://abc.supabase.co\n'), 'https://abc.supabase.co');
  assert.equal(cleanEnv(' sb_publishable_x​ '), 'sb_publishable_x');
});

test('cleanEnv keeps a plain value as it is', () => {
  assert.equal(cleanEnv('abc-123_XYZ'), 'abc-123_XYZ');
});

test('cleanEnv treats empty or invisible-only values as missing', () => {
  assert.equal(cleanEnv(undefined), undefined);
  assert.equal(cleanEnv('﻿ '), undefined);
});
