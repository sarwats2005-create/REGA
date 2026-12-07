'use server';

import { z } from 'zod';
import { getAdminContext } from '@/lib/auth/guards';
import { getSession } from '@/lib/auth/profile';
import { isAvatarKey } from '@/lib/avatars';
import { createServerSupabase } from '@/lib/supabase/server';
import { dbError, fail, ok, type ActionResult } from './result';

/** Saves the avatar a person picked for themselves (only from their own set; the database checks again). */
export async function saveMyAvatar(key: unknown): Promise<ActionResult> {
  const { profile } = await getSession();
  if (!profile || !profile.active) return fail('notAllowed');
  if (typeof key !== 'string' || !isAvatarKey(profile.role, key)) return fail('generic');
  const supabase = await createServerSupabase();
  const { error } = await supabase.from('profiles').update({ avatar: key }).eq('id', profile.id);
  return error ? dbError(error) : ok(null);
}

const studentAvatar = z.object({ studentId: z.uuid(), key: z.string().max(3) });

/** A school admin picks a student's drawn avatar (kids set only; never a photo). */
export async function saveStudentAvatar(input: unknown): Promise<ActionResult> {
  const context = await getAdminContext();
  if (!context) return fail('notAllowed');
  const parsed = studentAvatar.safeParse(input);
  if (!parsed.success || !isAvatarKey('student', parsed.data.key)) return fail('generic');
  const { data, error } = await context.supabase
    .from('students')
    .update({ avatar: parsed.data.key })
    .eq('id', parsed.data.studentId)
    .eq('school_id', context.schoolId)
    .select('id');
  if (error) return dbError(error);
  return data && data.length > 0 ? ok(null) : fail('notAllowed');
}
