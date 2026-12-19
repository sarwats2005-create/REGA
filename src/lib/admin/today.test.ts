import { test } from 'node:test';
import assert from 'node:assert/strict';
import { legsToday, routeDayState, type DayStatus } from './today';

const day = (over: Partial<DayStatus>): DayStatus => ({
  route_id: 'r',
  school_id: 's',
  route_name: 'Test Route',
  trip_date: '2026-12-19',
  day_off: false,
  morning_needed: true,
  morning_trip_id: null,
  morning_status: null,
  morning_end_reason: null,
  afternoon_needed: true,
  afternoon_trip_id: null,
  afternoon_status: null,
  afternoon_end_reason: null,
  completed: false,
  ...over,
});

test('nothing started: judged by the morning start', () => {
  const legs = legsToday(day({}), '07:15:00', '13:30:00');
  assert.equal(legs.nextStart, '07:15');
  assert.equal(routeDayState(legs, '07:20'), 'later');
  assert.equal(routeDayState(legs, '07:31'), 'late');
});

test('morning done: not finished, judged by the afternoon start', () => {
  const legs = legsToday(day({ morning_status: 'finished' }), '07:15:00', '13:30:00');
  assert.deepEqual([legs.morning, legs.afternoon], ['done', 'todo']);
  assert.equal(routeDayState(legs, '10:00'), 'later');
  assert.equal(routeDayState(legs, '13:50'), 'late');
});

test('either trip running = running', () => {
  assert.equal(routeDayState(legsToday(day({ afternoon_status: 'running', morning_status: 'finished' }), '07:15', '13:30'), '14:00'), 'running');
});

test('completed = finished, also when a trip has no children', () => {
  const legs = legsToday(day({ morning_needed: false, afternoon_status: 'finished', completed: true }), '07:15', '13:30');
  assert.equal(legs.morning, null);
  assert.equal(routeDayState(legs, '15:00'), 'finished');
});

test('a day without school is dayOff, never late', () => {
  assert.equal(routeDayState(legsToday(day({}), '07:15', '13:30'), '09:00', false), 'dayOff');
});
