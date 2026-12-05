import { getTranslations } from 'next-intl/server';
import type { UserRole } from '@/types/database';
import type { NavItem } from './BottomTabBar';

export interface NavLabels {
  home: string;
  schools: string;
  students: string;
  parents: string;
  routes: string;
  account: string;
}

/** Tab names in the current language (server only). */
export async function getNavLabels(): Promise<NavLabels> {
  const t = await getTranslations('nav');
  return {
    home: t('home'),
    schools: t('schools'),
    students: t('students'),
    parents: t('parents'),
    routes: t('routes'),
    account: t('account'),
  };
}

/**
 * Bottom tabs per role. School admins: Home (with buses and drivers), Students, Parents, Routes, Account.
 * Driver and parent use single-screen layouts with an "Account" button in the top bar.
 */
export function roleNav(role: UserRole, labels: NavLabels): NavItem[] | undefined {
  if (role === 'owner') {
    return [
      { href: '/owner', label: labels.schools, icon: 'school' },
      { href: '/account', label: labels.account, icon: 'account' },
    ];
  }
  if (role === 'admin') {
    return [
      { href: '/admin', label: labels.home, icon: 'home' },
      { href: '/admin/students', label: labels.students, icon: 'students' },
      { href: '/admin/parents', label: labels.parents, icon: 'parents' },
      { href: '/admin/routes', label: labels.routes, icon: 'routes' },
      { href: '/account', label: labels.account, icon: 'account' },
    ];
  }
  return undefined;
}
