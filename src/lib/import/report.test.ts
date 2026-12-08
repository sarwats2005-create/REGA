import { test } from 'node:test';
import assert from 'node:assert/strict';

function at<T>(list: T[], i: number): T {
  const item = list[i];
  assert.ok(item !== undefined);
  return item;
}
import { parseCsv } from './csv';
import { problemCsv, toCsvSafe } from './report';

test('formula cells are made safe', () => {
  assert.equal(toCsvSafe('=1+1'), "'=1+1");
  assert.equal(toCsvSafe('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(toCsvSafe('-3'), "'-3");
  assert.equal(toCsvSafe('Test Student 1'), 'Test Student 1');
});

test('the problem file reads back with the same values', () => {
  const text = problemCsv([
    { rowNo: 4, parent_phone: '+9647500000001', parent_name: 'Parent, Test', student_name: '=cmd', problem: 'Phone not valid' },
  ]);
  assert.ok(text.startsWith('﻿row,parent_phone'));
  const back = parseCsv(text);
  assert.ok(back.ok);
  assert.equal(at(back.rows, 0).parent_phone, '+9647500000001');
  assert.equal(at(back.rows, 0).parent_name, 'Parent, Test');
  assert.equal(at(back.rows, 0).student_name, '=cmd');
});
