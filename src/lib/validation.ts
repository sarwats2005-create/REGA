import { z } from 'zod';
import { PIN_PATTERN } from '@/lib/auth/driver-login-contract';
import type { ActionError } from '@/lib/actions/result';
import { cleanPersonName, personNameOk } from '@/lib/names';
import { GRADES } from '@/lib/grades';
import { GENDERS } from '@/types/database';

// Shapes of what the forms send. Used on the server (always) and in forms (for quick hints).
// Plain-language errors come from FIELD_ERRORS, so the user sees "Type a name", not "too_small".

export const PLANS = ['trial', 'paid'] as const;
export const LOCALES = ['ckb', 'ar', 'en', 'tr'] as const;
export const ROUTE_TYPES = ['morning', 'afternoon'] as const;
export const PASSWORD_MIN = 10;

const id = z.guid();
const text = (max: number) => z.string().trim().max(max);
const name = (max: number) => z.string().trim().min(1).max(max);
const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

/**
 * A person's name (owner 2026-12-12): cleaned to UPPERCASE A–Z + single spaces, anything else refused
 * with 'nameInvalid'. `required: false` allows an empty name (a parent added by phone only).
 */
const personName = (required = true) =>
  z
    .string()
    .max(120)
    .transform(cleanPersonName)
    .superRefine((value, ctx) => {
      if (value === '') {
        if (required) ctx.addIssue({ code: 'custom', message: 'nameRequired' });
      } else if (!personNameOk(value)) {
        ctx.addIssue({ code: 'custom', message: 'nameInvalid' });
      }
    });

export const StudentInput = z
  .object({
  id: id.nullable(),
  fullName: personName(),
  /** 'KG' or '1' … '12', picked from buttons (owner 2026-12-12). Required. */
  grade: z.enum(GRADES),
  /** Required for every student, old ones included (owner 2026-12-12). */
  gender: z.enum(GENDERS),
  addressNote: text(300),
  /** Only on "add student": an existing parent of this school... */
  parentId: id.nullable().optional(),
  /** ...or a new parent (phone + name) to create. A new student needs one of the two. */
  parentPhone: text(40).optional(),
  parentName: personName(false).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.id === null && !value.parentId && !value.parentPhone) {
      ctx.addIssue({ code: 'custom', path: ['parentPhone'], message: 'parentRequired' });
    }
  });
export type StudentInput = z.infer<typeof StudentInput>;

/** The parent's own home pin (owner rule 2026-12-13): one point for all their children, and the PIN again. */
export const ParentHomeInput = point.extend({ pin: z.string().regex(PIN_PATTERN) });
export type ParentHomeInput = z.infer<typeof ParentHomeInput>;

/** The area a school's buses serve: a circle, 1–60 km across from its centre. */
export const SchoolPlaceInput = point;
export type SchoolPlaceInput = z.infer<typeof SchoolPlaceInput>;

export const ServiceAreaInput = point.extend({ radiusKm: z.number().min(1).max(60) });
export type ServiceAreaInput = z.infer<typeof ServiceAreaInput>;

export const ParentInput = z.object({
  id: id.nullable(),
  fullName: personName(false),
  phone: z.string().trim().min(1).max(40),
  studentIds: z.array(id).max(20),
});
export type ParentInput = z.infer<typeof ParentInput>;

export const BusInput = z.object({
  id: id.nullable(),
  plate: name(20),
  seats: z.number().int().min(0).max(120),
});
export type BusInput = z.infer<typeof BusInput>;

export const DriverInput = z.object({
  id: id.nullable(),
  fullName: personName(),
  phone: z.string().trim().min(1).max(40),
  /** Required for a new driver or a new phone number; empty = keep the PIN. */
  pin: z.union([z.string().regex(PIN_PATTERN), z.literal('')]),
});
export type DriverInput = z.infer<typeof DriverInput>;

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** A route (owner 2026-12-16): every route has a morning trip and an afternoon trip. */
export const RouteInput = z.object({
  id: id.nullable(),
  name: name(80),
  /** Morning start (homes → school). */
  startTime: hhmm,
  /** Afternoon start (school → homes). */
  afternoonStart: hhmm,
  busId: id.nullable(),
  driverId: id.nullable(),
  /** Afternoon bus / driver; null = the same as the morning. */
  pmBusId: id.nullable(),
  pmDriverId: id.nullable(),
});
export type RouteInput = z.infer<typeof RouteInput>;

export const STOP_RIDES = ['both', 'morning', 'afternoon'] as const;

/** Which trips each child rides, and the afternoon order (null = the morning order reversed). */
export const RouteLegsInput = z.object({
  routeId: id,
  rides: z.array(z.object({ studentId: id, rides: z.enum(STOP_RIDES) })).max(300),
  afternoonOrder: z.array(id).max(300).nullable(),
});

export type RouteLegsInput = z.infer<typeof RouteLegsInput>;

export const RouteStopsInput = z.object({
  routeId: id,
  studentIds: z.array(id).max(300),
});

export const SchoolInput = z.object({
  id: id.nullable(),
  name: name(120),
  city: text(80),
  plan: z.enum(PLANS),
  busLimit: z.number().int().min(0).max(500),
  active: z.boolean(),
  defaultLocale: z.enum(LOCALES),
});
export type SchoolInput = z.infer<typeof SchoolInput>;

export const StaffInput = z.object({
  schoolId: id,
  fullName: personName(),
  email: z.email().max(200),
});
export type StaffInput = z.infer<typeof StaffInput>;

export const PasswordInput = z.object({
  password: z.string().min(PASSWORD_MIN).max(200),
  confirm: z.string().max(200),
});

export const LocationLinkInput = z.object({
  token: z.string().min(20).max(200),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/** First problem in a form → { error, field } for the screen. */
const FIELD_ERRORS: Record<string, ActionError> = {
  fullName: 'nameRequired',
  name: 'nameRequired',
  plate: 'plateRequired',
  seats: 'seatsInvalid',
  phone: 'phoneInvalid',
  parentPhone: 'phoneInvalid',
  pin: 'pinInvalid',
  email: 'emailInvalid',
  startTime: 'timeInvalid',
  afternoonStart: 'timeInvalid',
  busLimit: 'busLimitInvalid',
  password: 'passwordShort',
  gender: 'genderRequired',
  grade: 'gradeRequired',
  home: 'locationInvalid',
  lat: 'locationInvalid',
  lng: 'locationInvalid',
  radiusKm: 'areaInvalid',
  studentIds: 'tooManyStops',
};

export function firstIssue(error: z.ZodError): { error: ActionError; field?: string } {
  const issue = error.issues[0];
  if (issue?.code === 'custom' && issue.message === 'parentRequired') return { error: 'parentRequired', field: 'parentPhone' };
  const field = typeof issue?.path[0] === 'string' ? issue.path[0] : undefined;
  if (issue?.code === 'custom' && (issue.message === 'nameInvalid' || issue.message === 'nameRequired')) {
    return { error: issue.message, field };
  }
  return { error: (field && FIELD_ERRORS[field]) || 'generic', field };
}
