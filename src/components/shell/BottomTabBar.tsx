'use client';

import { GraduationCap, House, Route, School, UserRound, Users } from 'lucide-react';
import { Link, usePathname } from '@/i18n/navigation';

const ICONS = {
  home: House,
  school: School,
  students: GraduationCap,
  parents: Users,
  routes: Route,
  account: UserRound,
} as const;

export type NavIcon = keyof typeof ICONS;

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
}

/** Floating bottom tab bar with icon + word on every tab (never icons alone). */
export function BottomTabBar({ items, label }: { items: NavItem[]; label: string }) {
  const pathname = usePathname();
  // The tab whose address matches the most of the current page (so /admin/students lights "Students", not "Home").
  const activeHref = items
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <nav aria-label={label} className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <ul className="glass-bar mx-auto flex max-w-md items-stretch gap-1 rounded-2xl p-1.5 shadow-[var(--shadow-card)]">
        {items.map((item) => {
          const active = item.href === activeHref;
          const Icon = ICONS[item.icon];
          return (
            <li key={item.href} className="flex-1">
              <Link href={item.href} aria-current={active ? 'page' : undefined} className="tab">
                <Icon aria-hidden className="size-6" />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
