import type { ReactNode } from 'react';
import { BottomTabBar, type NavItem } from './BottomTabBar';
import { SideNav } from './SideNav';
import { TopBar, type BackLink } from './TopBar';

export interface SideNavConfig {
  items: NavItem[];
  bottom: NavItem;
  appName: string;
}

/**
 * The frame of every logged-in screen: sticky top bar, content, optional bottom tab bar (phones) and side menu
 * (computers, 1024 px and wider). `wide` lets a dashboard use the computer's whole width.
 */
export function AppShell({
  title,
  back,
  end,
  nav,
  side,
  navLabel = '',
  navInLayout = false,
  wide = false,
  children,
}: {
  title: string;
  back?: BackLink;
  end?: ReactNode;
  nav?: NavItem[];
  side?: SideNavConfig;
  navLabel?: string;
  /** The menus are drawn by the role's layout (RoleNavLayout): only keep room for the tab bar. */
  navInLayout?: boolean;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`flex min-h-dvh flex-col ${side ? 'lg:ps-64' : ''}`}>
      {side ? <SideNav items={side.items} bottom={side.bottom} label={navLabel} appName={side.appName} /> : null}
      <TopBar title={title} back={back} end={end} wide={wide} />
      <main
        id="main"
        className={`rise-in mx-auto flex w-full flex-1 flex-col gap-5 px-4 pt-4 md:px-6 ${wide ? 'max-w-3xl lg:max-w-6xl' : 'max-w-3xl'} ${
          nav || navInLayout ? `pb-tabbar ${side || navInLayout ? 'lg:pb-8' : ''}` : 'pb-safe'
        }`}
      >
        {children}
      </main>
      {nav ? <BottomTabBar items={nav} label={navLabel} /> : null}
    </div>
  );
}
