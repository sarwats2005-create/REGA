import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { BottomTabBar } from './BottomTabBar';
import { getNavLabels, roleNav, roleSideNav } from './nav';
import { SideNav } from './SideNav';

/**
 * The owner's / school admin's menus: bottom tabs on phones, side menu on computers. Rendered by the role's
 * layout, so the menus stay on screen while the next page loads (the tapped tab can slide open).
 */
export async function RoleNav({ role }: { role: 'owner' | 'admin' }) {
  const t = await getTranslations();
  const labels = await getNavLabels();
  const nav = roleNav(role, labels);
  const side = roleSideNav(role, labels);
  return (
    <>
      {side ? <SideNav items={side.items} bottom={side.bottom} label={t('common.mainNav')} appName={t('app.name')} /> : null}
      {nav ? <BottomTabBar items={nav} label={t('common.mainNav')} /> : null}
    </>
  );
}

/** Layout body for a role with menus: space for the side menu on computers, then the page, then the menus. */
export function RoleNavLayout({ role, children }: { role: 'owner' | 'admin'; children: ReactNode }) {
  return (
    <>
      <div className="lg:ps-64">{children}</div>
      <RoleNav role={role} />
    </>
  );
}
