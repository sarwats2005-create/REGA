import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeText, isGrade, readGrade, stageOf, type GradeT } from './grades';

test('stages: KG, 1–6 primary, 7–9 middle, 10–12 secondary (owner 2026-12-12)', () => {
  assert.equal(stageOf('KG'), 'kg');
  assert.equal(stageOf('1'), 'primary');
  assert.equal(stageOf('6'), 'primary');
  assert.equal(stageOf('7'), 'middle');
  assert.equal(stageOf('9'), 'middle');
  assert.equal(stageOf('10'), 'secondary');
  assert.equal(stageOf('12'), 'secondary');
  assert.equal(stageOf('0'), null);
  assert.equal(stageOf('13'), null);
  assert.equal(stageOf('3A'), null);
  assert.equal(stageOf(''), null);
});

test('only the 13 classes are valid', () => {
  assert.ok(isGrade('KG'));
  assert.ok(isGrade('12'));
  assert.ok(!isGrade('07'));
  assert.ok(!isGrade('kg'));
});

test('reading a typed class', () => {
  assert.equal(readGrade(' 3 '), '3');
  assert.equal(readGrade('٣'), '3');
  assert.equal(readGrade('۱۰'), '10');
  assert.equal(readGrade('04'), '4');
  assert.equal(readGrade('Kindergarten'), 'KG');
  assert.equal(readGrade('روضة'), 'KG');
  assert.equal(readGrade('باخچەی ساوایان'), 'KG');
  assert.equal(readGrade('0'), null);
  assert.equal(readGrade('13'), null);
  assert.equal(readGrade('Grade 3'), null);
  assert.equal(readGrade(''), null);
});

test('how a class is shown', () => {
  const t: GradeT = (key, values) => (values ? `${key}(${values.grade},${values.stage})` : key);
  assert.equal(gradeText(t, '3'), 'students.classOf(3,students.stages.primary)');
  assert.equal(gradeText(t, 'KG'), 'students.stages.kg');
  assert.equal(gradeText(t, '3A'), 'students.gradeMissing');
  assert.equal(gradeText(t, null), 'students.gradeMissing');
});
