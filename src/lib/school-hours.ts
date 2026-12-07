import type { RouteType } from '@/types/database';

/** A school's start and end time, 'HH:MM' (Iraq time). Hints only: they never block a save. */
export interface SchoolHours {
  start: string;
  end: string;
}

/** Used until the school saves its own hours (and before migration 0016 is applied). */
export const DEFAULT_HOURS: SchoolHours = { start: '08:00', end: '13:30' };

/** How long before school starts a new morning route leaves. */
export const MORNING_LEAD_MINUTES = 45;

const toMinutes = (time: string) => {
  const [h = '0', m = '0'] = time.split(':');
  return Number(h) * 60 + Number(m);
};
const toTime = (minutes: number) => {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** 'HH:MM:SS' or 'HH:MM' → 'HH:MM'. */
export const shortTime = (time: string) => time.slice(0, 5);

/** The start time a new route gets: morning = 45 min before school starts, afternoon = when school ends. */
export function defaultRouteStart(type: RouteType, hours: SchoolHours): string {
  return type === 'morning' ? toTime(toMinutes(hours.start) - MORNING_LEAD_MINUTES) : shortTime(hours.end);
}

/**
 * Does the route fit the school hours?
 * 'late'  = a morning bus leaves at or after the time school starts.
 * 'early' = an afternoon bus leaves before school ends.
 */
export function routeFit(type: RouteType, start: string, hours: SchoolHours): 'late' | 'early' | null {
  if (!/^\d\d:\d\d/.test(start)) return null;
  if (type === 'morning') return toMinutes(start) >= toMinutes(hours.start) ? 'late' : null;
  return toMinutes(start) < toMinutes(hours.end) ? 'early' : null;
}

/** "08:00 – 13:30" kept left-to-right inside Kurdish / Arabic text. */
export const hoursText = (hours: SchoolHours) => `\u2066${hours.start} – ${hours.end}\u2069`;
