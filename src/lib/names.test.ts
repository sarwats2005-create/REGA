import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanPersonName, personNameOk, typedPersonName } from './names';

test('cleanPersonName: UPPERCASE, squeezed spaces, hyphens and dots become spaces', () => {
  assert.equal(cleanPersonName('  ahmed   karim ali '), 'AHMED KARIM ALI');
  assert.equal(cleanPersonName("al-hasan o'neil"), 'AL HASAN O NEIL');
  assert.equal(cleanPersonName('m. ali'), 'M ALI');
  assert.equal(cleanPersonName(''), '');
});

test('personNameOk: only A–Z words with single spaces', () => {
  assert.equal(personNameOk('AHMED KARIM'), true);
  assert.equal(personNameOk('AHMED'), true);
  assert.equal(personNameOk(''), false);
  assert.equal(personNameOk('Ahmed'), false);
  assert.equal(personNameOk('AHMED  KARIM'), false);
  assert.equal(personNameOk('TEST STUDENT 1'), false);
  assert.equal(personNameOk('ئەحمەد'), false);
  assert.equal(personNameOk('ŞÊRKO'), false);
});

test('a cleaned English name passes; a Kurdish/Arabic one never does', () => {
  assert.equal(personNameOk(cleanPersonName('sara  omar')), true);
  assert.equal(personNameOk(cleanPersonName('ئەحمەد کەریم')), false);
  assert.equal(personNameOk(cleanPersonName('Test Student 1')), false);
});

test('typedPersonName: what a name box keeps while typing', () => {
  assert.equal(typedPersonName('ahmed '), 'AHMED ');
  assert.equal(typedPersonName('  ahmed  karim'), 'AHMED KARIM');
  assert.equal(typedPersonName('ahmed1 ئە'), 'AHMED ');
  assert.equal(typedPersonName('al-hasan'), 'AL HASAN');
});
