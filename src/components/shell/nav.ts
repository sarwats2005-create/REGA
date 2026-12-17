import { getTranslations } from 'next-intl/server';
import type { UserRole } from '@/types/database';
import type { NavItem } from './navIcons';

export interface NavLabels {
  today: string;
  schools: string;
  students: string;
  parents: string;
  fleet: string;
  buses: string;
  drivers: string;
  routes: string;
  schoolDays: string;
  serviceArea: string;
  schoolPlace: string;
  account: string;
}

/** Menu names in the current language (server only). */
export async function getNavLabels(): Promise<NavLabels> {
  const t = await getTranslations();
  return {
    today: t('today.title'),
    schools: t('nav.schools'),
    students: t('nav.students'),
    parents: t('nav.parents'),
    fleet: t('fleet.title'),
    buses: t('admin.buses'),
    drivers: t('admin.drivers'),
    routes: t('nav.routes'),
    schoolDays: t('schoolDays.title'),
    serviceArea: t('area.title'),
    schoolPlace: t('schoolPlace.title'),
    account: t('nav.account'),
  };
}

/**
 * Phone bottom tabs per role. School admins: Today (with buses, drivers and school days as cards), Students,
 * Parents, Routes, Account. Driver and parent use single-screen layouts with an "Account" button in the top bar.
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
      { href: '/admin', label: labels.today, icon: 'home' },
      { href: '/admin/students', label: labels.students, icon: 'students' },
      { href: '/admin/parents', label: labels.parents, icon: 'parents' },
      { href: '/admin/routes', label: labels.routes, icon: 'routes' },
      { href: '/account', label: labels.account, icon: 'account' },
    ];
  }
  return undefined;
}

/** Computer side menu (1024 px and wider): every section, Account at the bottom. */
export function roleSideNav(role: UserRole, labels: NavLabels): { items: NavItem[]; bottom: NavItem } | undefined {
  const account: NavItem = { href: '/account', label: labels.account, icon: 'account' };
  if (role === 'owner') return { items: [{ href: '/owner', label: labels.schools, icon: 'school' }], bottom: account };
  if (role === 'admin') {
    return {
      items: [
        { href: '/admin', label: labels.today, icon: 'home' },
        { href: '/admin/students', label: labels.students, icon: 'students' },
        { href: '/admin/parents', label: labels.parents, icon: 'parents' },
        { href: '/admin/fleet', label: labels.fleet, icon: 'area' },
        { href: '/admin/buses', label: labels.buses, icon: 'buses' },
        { href: '/admin/drivers', label: labels.drivers, icon: 'drivers' },
        { href: '/admin/routes', label: labels.routes, icon: 'routes' },
        { href: '/admin/school-days', label: labels.schoolDays, icon: 'days' },
        { href: '/admin/service-area', label: labels.serviceArea, icon: 'area' },
        { href: '/admin/school-place', label: labels.schoolPlace, icon: 'school' },
      ],
      bottom: account,
    };
  }
  return undefined;
}
