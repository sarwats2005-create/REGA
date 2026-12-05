'use server';

import { getParentContext } from '@/lib/auth/guards';
import { dbError, fail, ok, type ActionResult } from './result';

/** The parent accepts the privacy notice (first login). Only the parent can do this for themselves. */
export async function acceptConsent(): Promise<ActionResult> {
  const context = await getParentContext();
  if (!context) return fail('notAllowed');
  const { error } = await context.supabase.rpc('parent_give_consent');
  if (error) return dbError(error);
  return ok(null);
}
