import 'server-only';
import { redirect } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import type { UserRole } from '@/types/database';
import { getSession, type Profile, type SchoolSummary } from './profile';

export const ROLE_HOME: Record<UserRole, `/${UserRole}`> = {
  owner: '/owner',
  admin: '/admin',
  driver: '/driver',
  parent: '/parent',
};

export type AccountState = 'ok' | 'no-profile' | 'turned-off';

export function accountState(profile: Profile | null, school: SchoolSummary | null): AccountState {
  if (!profile) return 'no-profile';
  if (!profile.active) return 'turned-off';
  if (profile.role !== 'owner' && !school?.active) return 'turned-off';
  return 'ok';
}

/**
 * Use at the top of each role's layout. Logged-out users go to login; anyone with
 * the wrong role (or a turned-off account) goes back to "/", which shows the right screen.
 */
export async function requireRole(
  locale: Locale,
  role: UserRole,
): Promise<{ profile: Profile; school: SchoolSummary | null }> {
  const { userId, profile, school, tempPassword } = await getSession();
  if (!userId) {
    return redirect({ href: '/login', locale });
  }
  if (!profile || profile.role !== role || accountState(profile, school) !== 'ok') {
    return redirect({ href: '/', locale });
  }
  // A temporary password from the owner must be replaced before anything else (audit F-15).
  // The Account page uses requireAccount, so it stays open.
  if (tempPassword && (role === 'admin' || role === 'owner')) {
    return redirect({ href: '/account', locale });
  }
  return { profile, school };
}

/** Any logged-in user with a working account. */
export async function requireAccount(locale: Locale): Promise<{ profile: Profile; school: SchoolSummary | null }> {
  const { userId, profile, school } = await getSession();
  if (!userId) {
    return redirect({ href: '/login', locale });
  }
  if (!profile || accountState(profile, school) !== 'ok') {
    return redirect({ href: '/', locale });
  }
  return { profile, school };
}
