import 'server-only';
import { DEFAULT_HOURS, shortTime, type SchoolHours } from '@/lib/school-hours';
import type { createServerSupabase } from '@/lib/supabase/server';

type ServerSupabase = Awaited<ReturnType<typeof createServerSupabase>>;

/**
 * The school's hours, read with the logged-in client. Asked separately and never fatal:
 * before migration 0016 is applied the columns do not exist, and the defaults are used.
 */
export async function loadSchoolHours(supabase: ServerSupabase, schoolId: string): Promise<{ hours: SchoolHours; ready: boolean }> {
  const { data, error } = await supabase.from('schools').select('school_start, school_end').eq('id', schoolId).maybeSingle();
  if (error || !data) return { hours: DEFAULT_HOURS, ready: false };
  return { hours: { start: shortTime(data.school_start), end: shortTime(data.school_end) }, ready: true };
}
