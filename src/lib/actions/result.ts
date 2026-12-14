// What every save action returns. Error names match the "errors" texts in src/messages/*.json,
// so the screen can show a plain sentence in the user's language.

export const ACTION_ERRORS = [
  'generic',
  'notAllowed',
  'nameRequired',
  'phoneInvalid',
  'pinInvalid',
  'emailInvalid',
  'plateRequired',
  'plateTaken',
  'seatsInvalid',
  'busLimit',
  'busLimitInvalid',
  'timeInvalid',
  'phoneTaken',
  'driverExists',
  'emailTaken',
  'passwordShort',
  'passwordMismatch',
  'tooManyStops',
  'childRequired',
  'locationInvalid',
  'hoursInvalid',
  'linkInvalid',
  'childNeedsParent',
  'parentRequired',
  'tooManyParents',
  'importNotReady',
  'importNothing',
  'csvEmpty',
  'csvTooBig',
  'csvTooManyRows',
  'csvBadQuote',
  'csvBadHeader',
  'csvSemicolon',
  'csvNotText',
  'joinPhoneWrong',
  'pinTooEasy',
  'joinLoginLater',
  'nameInvalid',
  'genderRequired',
  'studentDuplicate',
  'childHasParent',
  'passwordWrong',
  'gradeRequired',
  'pinWrong',
  'pinLocked',
  'homeOutsideArea',
  'homeParentOnly',
  'areaInvalid',
  'schoolOutsideArea',
  'schoolPinOutsideCircle',
  'tripNotRunning',
  'stopsOpen',
] as const;

export type ActionError = (typeof ACTION_ERRORS)[number];

export type ActionFail = {
  ok: false;
  error: ActionError;
  /** Which form field the error belongs to (shown under that field). */
  field?: string;
  values?: Record<string, string | number>;
};

export type ActionResult<T = null> = { ok: true; data: T } | ActionFail;

export function ok<T>(data: T): { ok: true; data: T } {
  return { ok: true, data };
}

export function fail(error: ActionError, field?: string, values?: Record<string, string | number>): ActionFail {
  return { ok: false, error, field, values };
}

/** Turns a database error into a plain error name. */
export function dbError(error: { code?: string; message?: string; details?: string } | null | undefined): ActionFail {
  const message = error?.message ?? '';
  // Migration 0020. A duplicate carries the existing student's id, so the screen can open it.
  if (message.includes('student_duplicate')) {
    const existingId = /^[0-9a-f-]{36}$/i.test(error?.details ?? '') ? (error?.details ?? '') : '';
    return fail('studentDuplicate', 'fullName', existingId ? { studentId: existingId } : undefined);
  }
  if (message.includes('name_invalid')) return fail('nameInvalid', 'fullName');
  if (message.includes('gender_missing')) return fail('genderRequired', 'gender');
  if (message.includes('grade_invalid')) return fail('gradeRequired', 'grade');
  if (message.includes('parent_links_one_parent')) return fail('childHasParent', 'children');
  if (message.includes('bus_limit_reached')) return fail('busLimit');
  if (message.includes('too_many_stops')) return fail('tooManyStops');
  if (message.includes('student_needs_parent')) return fail('childNeedsParent');
  if (message.includes('too_many_parents')) return fail('tooManyParents');
  if (message.includes('home_invalid')) return fail('locationInvalid', 'home');
  // Migration 0022: only the parent sets the home, inside the area the school serves.
  if (message.includes('home_outside_area')) return fail('homeOutsideArea', 'home');
  // Migration 0025: the school pin stays inside the circle; a trip ends only when every child is done.
  if (message.includes('school_outside_area')) return fail('schoolPinOutsideCircle');
  if (message.includes('outside_area')) return fail('schoolOutsideArea');
  if (message.includes('trip_not_running')) return fail('tripNotRunning');
  if (message.includes('stops_open')) return fail('stopsOpen');
  if (message.includes('home_parent_only')) return fail('homeParentOnly', 'home');
  if (message.includes('area_invalid')) return fail('areaInvalid');
  if (message.includes('hours_invalid')) return fail('hoursInvalid');
  if (error?.code === '42501' || message.includes('not_allowed') || message.includes('row-level security')) {
    return fail('notAllowed');
  }
  return fail('generic');
}
