import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { AppShell } from './AppShell';
import { getNavLabels, roleNav } from './nav';
import type { BackLink } from './TopBar';

/** AppShell with the owner's or school admin's bottom tabs. */
export async function RoleShell({
  role,
  title,
  back,
  end,
  children,
}: {
  role: 'owner' | 'admin';
  title: string;
  back?: BackLink;
  end?: ReactNode;
  children: ReactNode;
}) {
  const t = await getTranslations('common');
  const nav = roleNav(role, await getNavLabels());
  return (
    <AppShell title={title} back={back} end={end} nav={nav} navLabel={t('mainNav')}>
      {children}
    </AppShell>
  );
}
