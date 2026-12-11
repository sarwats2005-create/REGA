import { z } from 'zod';

// Shared by the login screen and /api/auth/driver-login + /api/auth/parent-login (phone + 4-digit PIN).

export const PIN_PATTERN = /^\d{4}$/;

export const DriverLoginRequest = z.object({
  phone: z.string().min(6).max(24),
  pin: z.string().regex(PIN_PATTERN),
});

export const DriverLoginResponse = z.union([
  z.object({ ok: z.literal(true) }),
  z.object({
    ok: z.literal(false),
    error: z.enum(['invalid', 'pin_wrong', 'locked', 'rate_limited', 'server']),
    minutes: z.number().int().positive().optional(),
  }),
]);

export type DriverLoginResponse = z.infer<typeof DriverLoginResponse>;

/** Parents log in the same way as drivers (phone + PIN), so they share the shapes. */
export const PinLoginRequest = DriverLoginRequest;
export const PinLoginResponse = DriverLoginResponse;
export type PinLoginResponse = DriverLoginResponse;
