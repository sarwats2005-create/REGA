'use server';

import { z } from 'zod';
import { locales } from '@/i18n/routing';
import { getAdminContext, getDriverContext, getParentContext } from '@/lib/auth/guards';
import { dbError, fail, ok, type ActionResult } from './result';

const subscription = z.object({
  endpoint: z.url().startsWith('https://').max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
  locale: z.enum(locales),
});

/** Saves this phone for alerts (parent only, own row; the database checks again). */
export async function savePushSubscription(input: unknown): Promise<ActionResult> {
  const context = await getParentContext();
  if (!context) return fail('notAllowed');
  const parsed = subscription.safeParse(input);
  if (!parsed.success) return fail('generic');
  const { endpoint, keys, locale } = parsed.data;
  const { error } = await context.supabase.rpc('push_subscribe', {
    p_endpoint: endpoint,
    p_subscription: { endpoint, keys },
    p_locale: locale,
  });
  return error ? dbError(error) : ok(null);
}

/** Stops alerts on this phone (parent or admin; only the caller's own row is deleted). */
export async function removePushSubscription(endpoint: unknown): Promise<ActionResult> {
  const context = (await getParentContext()) ?? (await getAdminContext());
  if (!context) return fail('notAllowed');
  const parsed = z.url().max(1000).safeParse(endpoint);
  if (!parsed.success) return fail('generic');
  const { error } = await context.supabase.rpc('push_unsubscribe', { p_endpoint: parsed.data });
  return error ? dbError(error) : ok(null);
}

/** Saves the driver's phone for "Trip still running" reminders (migration 0026; own row, the database checks again). */
export async function saveDriverPushSubscription(input: unknown): Promise<ActionResult> {
  const context = await getDriverContext();
  if (!context) return fail('notAllowed');
  const parsed = subscription.safeParse(input);
  if (!parsed.success) return fail('generic');
  const { endpoint, keys, locale } = parsed.data;
  const { error } = await context.supabase.rpc('driver_push_subscribe', {
    p_endpoint: endpoint,
    p_subscription: { endpoint, keys },
    p_locale: locale,
  });
  return error ? dbError(error) : ok(null);
}

/** Saves the admin's phone for "a bus went silent" alerts (migration 0030; own row, the database checks again). */
export async function saveAdminPushSubscription(input: unknown): Promise<ActionResult> {
  const context = await getAdminContext();
  if (!context) return fail('notAllowed');
  const parsed = subscription.safeParse(input);
  if (!parsed.success) return fail('generic');
  const { endpoint, keys, locale } = parsed.data;
  const { error } = await context.supabase.rpc('admin_push_subscribe', {
    p_endpoint: endpoint,
    p_subscription: { endpoint, keys },
    p_locale: locale,
  });
  return error ? dbError(error) : ok(null);
}
