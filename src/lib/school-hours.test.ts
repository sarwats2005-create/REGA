import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultRouteStart, routeFit } from './school-hours';

const hours = { start: '08:00', end: '13:30' };

test('a new morning route leaves 45 minutes before school starts', () => {
  assert.equal(defaultRouteStart('morning', hours), '07:15');
  assert.equal(defaultRouteStart('morning', { start: '00:30', end: '05:00' }), '23:45');
});

test('a new afternoon route leaves when school ends', () => {
  assert.equal(defaultRouteStart('afternoon', { start: '08:00', end: '13:30:00' }), '13:30');
});

test('a morning bus leaving at or after school start is late', () => {
  assert.equal(routeFit('morning', '07:59', hours), null);
  assert.equal(routeFit('morning', '08:00', hours), 'late');
  assert.equal(routeFit('morning', '08:10', hours), 'late');
});

test('an afternoon bus leaving before school ends is early', () => {
  assert.equal(routeFit('afternoon', '13:29', hours), 'early');
  assert.equal(routeFit('afternoon', '13:30', hours), null);
  assert.equal(routeFit('afternoon', '', hours), null);
});
