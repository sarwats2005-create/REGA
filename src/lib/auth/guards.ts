import 'server-only';
import { createServerSupabase } from '@/lib/supabase/server';
import { getSession, type Profile } from './profile';

// Checks for server actions (pages use requireRole, which redirects instead).
// Both return a Supabase client that acts as the logged-in person, so RLS still applies.

type ServerSupabase = Awaited<ReturnType<typeof createServerSupabase>>;

export interface AdminContext {
  supabase: ServerSupabase;
  profile: Profile;
  schoolId: string;
}

export interface OwnerContext {
  supabase: ServerSupabase;
  profile: Profile;
}

/** The logged-in school admin of an active school, or null. */
export async function getAdminContext(): Promise<AdminContext | null> {
  const { profile, school } = await getSession();
  if (!profile || profile.role !== 'admin' || !profile.active || !profile.school_id) return null;
  if (!school?.active || school.id !== profile.school_id) return null;
  return { supabase: await createServerSupabase(), profile, schoolId: profile.school_id };
}

export interface ParentContext {
  supabase: ServerSupabase;
  profile: Profile;
  schoolId: string;
}

/** The logged-in parent of an active school, or null. */
export async function getParentContext(): Promise<ParentContext | null> {
  const { profile, school } = await getSession();
  if (!profile || profile.role !== 'parent' || !profile.active || !profile.school_id) return null;
  if (!school?.active || school.id !== profile.school_id) return null;
  return { supabase: await createServerSupabase(), profile, schoolId: profile.school_id };
}

export type DriverContext = ParentContext;

/** The logged-in driver of an active school, or null. */
export async function getDriverContext(): Promise<DriverContext | null> {
  const { profile, school } = await getSession();
  if (!profile || profile.role !== 'driver' || !profile.active || !profile.school_id) return null;
  if (!school?.active || school.id !== profile.school_id) return null;
  return { supabase: await createServerSupabase(), profile, schoolId: profile.school_id };
}

/** The logged-in platform owner, or null. */
export async function getOwnerContext(): Promise<OwnerContext | null> {
  const { profile } = await getSession();
  if (!profile || profile.role !== 'owner' || !profile.active) return null;
  return { supabase: await createServerSupabase(), profile };
}
