import type { ReactNode } from 'react';
import { AppShell } from './AppShell';
import type { BackLink } from './TopBar';

/**
 * AppShell for owner and school admin screens. Their menus come from the role's layout (RoleNavLayout);
 * this keeps room for them.
 */
export function RoleShell({
  title,
  back,
  end,
  wide,
  children,
}: {
  role: 'owner' | 'admin';
  title: string;
  back?: BackLink;
  end?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <AppShell title={title} back={back} end={end} navInLayout wide={wide}>
      {children}
    </AppShell>
  );
}
