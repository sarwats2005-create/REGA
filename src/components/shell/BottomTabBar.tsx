'use client';

import type { ComponentType } from 'react';
import { GraduationCap, School } from 'lucide-react';
import {
  BottomNavigation,
  BottomNavigationHighlight,
  BottomNavigationHighlightItem,
  BottomNavigationItem,
} from '@animate-ui/react/primitives/bottom-navigation';
import { Home03, Route, User, Users } from '@/components/icons/animated';
import { Link, usePathname } from '@/i18n/navigation';

interface TabIconProps {
  size?: number;
  className?: string;
  /** Animated icons play when their tab becomes the current one. */
  animate?: boolean;
  initial?: boolean;
}

// Animated Hugeicons where Animate UI has one; the two without one stay still (lucide).
const StillSchool = ({ size = 24, className }: TabIconProps) => <School size={size} strokeWidth={1.7} className={className} />;
const StillCap = ({ size = 24, className }: TabIconProps) => (
  <GraduationCap size={size} strokeWidth={1.7} className={className} />
);

const ICONS: Record<'home' | 'school' | 'students' | 'parents' | 'routes' | 'account', ComponentType<TabIconProps>> = {
  home: Home03,
  school: StillSchool,
  students: StillCap,
  parents: Users,
  routes: Route,
  account: User,
};

export type NavIcon = keyof typeof ICONS;

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
}

/**
 * Floating bottom tab bar (icon + word on every tab, never icons alone). The grey highlight slides to the
 * current tab and its icon plays once (Animate UI BottomNavigation).
 */
export function BottomTabBar({ items, label }: { items: NavItem[]; label: string }) {
  const pathname = usePathname();
  // The tab whose address matches the most of the current page (so /admin/students lights "Students", not "Home").
  const activeHref = items
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <BottomNavigation value={activeHref} aria-label={label} className="mx-auto max-w-md">
        <BottomNavigationHighlight className="tab-highlight absolute inset-0 z-0">
          <ul className="glass-bar flex items-stretch gap-1 rounded-[1.5rem] border border-line p-1.5 shadow-[var(--shadow-card)]">
            {items.map((item) => {
              const active = item.href === activeHref;
              const Icon = ICONS[item.icon];
              return (
                <li key={item.href} className="flex-1">
                  <BottomNavigationHighlightItem value={item.href}>
                    <BottomNavigationItem value={item.href} asChild>
                      <Link href={item.href} aria-current={active ? 'page' : undefined} className="tab">
                        <Icon aria-hidden size={24} animate={active} initial={false} />
                        <span>{item.label}</span>
                      </Link>
                    </BottomNavigationItem>
                  </BottomNavigationHighlightItem>
                </li>
              );
            })}
          </ul>
        </BottomNavigationHighlight>
      </BottomNavigation>
    </div>
  );
}
