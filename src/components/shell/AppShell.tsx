import type { ReactNode } from 'react';
import { BottomTabBar, type NavItem } from './BottomTabBar';
import { TopBar, type BackLink } from './TopBar';

/** The frame of every logged-in screen: sticky top bar, content, optional bottom tab bar. */
export function AppShell({
  title,
  back,
  end,
  nav,
  navLabel = '',
  children,
}: {
  title: string;
  back?: BackLink;
  end?: ReactNode;
  nav?: NavItem[];
  navLabel?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar title={title} back={back} end={end} />
      <main
        id="main"
        className={`rise-in mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 pt-4 md:px-6 ${nav ? 'pb-tabbar' : 'pb-safe'}`}
      >
        {children}
      </main>
      {nav ? <BottomTabBar items={nav} label={navLabel} /> : null}
    </div>
  );
}
