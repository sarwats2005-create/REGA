import { test } from 'node:test';
import assert from 'node:assert/strict';

function at<T>(list: T[], i: number): T {
  const item = list[i];
  assert.ok(item !== undefined);
  return item;
}
import { CSV_MAX_ROWS, decodeCsv, parseCsv } from './csv';

const HEADER = 'parent_phone,parent_name,student_name,grade,home_lat,home_lng,address_note,route_name';

test('reads a normal file', () => {
  const r = parseCsv(`${HEADER}\n0750 000 0001,Test Parent A,Test Student 1,3,36.19,44.01,,\n`);
  assert.ok(r.ok);
  assert.equal(r.rows.length, 1);
  assert.equal(at(r.rows, 0).rowNo, 2);
  assert.equal(at(r.rows, 0).student_name, 'Test Student 1');
  // Old home columns still load, but are skipped (only the parent sets the home).
  assert.equal('home_lat' in at(r.rows, 0), false);
});

test('Excel file: BOM, CRLF and a quoted name with a comma', () => {
  const r = parseCsv(`﻿${HEADER}\r\n0750 000 0001,"Parent, Test",Test Student 1,,,,"Street 5, house 2",\r\n`);
  assert.ok(r.ok);
  assert.equal(at(r.rows, 0).parent_name, 'Parent, Test');
  assert.equal(at(r.rows, 0).address_note, 'Street 5, house 2');
  assert.equal(at(r.rows, 0).parent_phone, '0750 000 0001');
});

test('quotes inside quotes', () => {
  const r = parseCsv(`${HEADER}\n0750 000 0001,"Test ""A""",Test Student 1,,,,,\n`);
  assert.ok(r.ok);
  assert.equal(at(r.rows, 0).parent_name, 'Test "A"');
});

test('semicolon file gives a clear error', () => {
  const r = parseCsv('parent_phone;parent_name;student_name\n0750;A;B\n');
  assert.deepEqual(r, { ok: false, error: 'csvSemicolon' });
});

test('unknown or missing columns are refused', () => {
  assert.deepEqual(parseCsv('parent_phone,parent_name,student_name,pin\na,b,c,d\n'), { ok: false, error: 'csvBadHeader' });
  assert.deepEqual(parseCsv('parent_phone,student_name\na,b\n'), { ok: false, error: 'csvBadHeader' });
});

test('only 3 columns, any order, header with * is fine', () => {
  const r = parseCsv('student_name,parent_phone*,parent_name*\nTest Student 1,0750 000 0001,Test Parent A\n');
  assert.ok(r.ok);
  assert.equal(at(r.rows, 0).parent_name, 'Test Parent A');
  assert.equal(at(r.rows, 0).grade, '');
});

test('empty file, header only, broken quote', () => {
  assert.deepEqual(parseCsv(''), { ok: false, error: 'csvEmpty' });
  assert.deepEqual(parseCsv(`${HEADER}\n\n`), { ok: false, error: 'csvEmpty' });
  assert.deepEqual(parseCsv(`${HEADER}\n0750,"open,b,c\n`), { ok: false, error: 'csvBadQuote' });
});

test('blank lines are skipped and row numbers stay the Excel ones', () => {
  const r = parseCsv(`${HEADER}\n\n0750 000 0001,A,B,,,,,\n`);
  assert.ok(r.ok);
  assert.equal(at(r.rows, 0).rowNo, 3);
});

test('too many rows', () => {
  const body = Array.from({ length: CSV_MAX_ROWS + 1 }, () => '0750 000 0001,A,B').join('\n');
  assert.deepEqual(parseCsv(`parent_phone,parent_name,student_name\n${body}\n`), { ok: false, error: 'csvTooManyRows' });
});

test('a problem-rows file can be uploaded again', () => {
  const r = parseCsv(`row,${HEADER},problem\n5,'+9647500000001,A,B,,,,,phone\n`);
  assert.ok(r.ok);
  assert.equal(at(r.rows, 0).parent_phone, '+9647500000001');
  assert.equal(at(r.rows, 0).rowNo, 2);
});

test('a file that is not UTF-8 is refused', () => {
  assert.deepEqual(decodeCsv(new Uint8Array([0x61, 0xff, 0x62])), { ok: false, error: 'csvNotText' });
  const ok = decodeCsv(new TextEncoder().encode('سڵاو'));
  assert.deepEqual(ok, { ok: true, text: 'سڵاو' });
});
