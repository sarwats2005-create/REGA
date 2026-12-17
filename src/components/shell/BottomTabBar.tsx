'use client';

import { useState, type CSSProperties } from 'react';

import { Link, usePathname } from '@/i18n/navigation';
import { activeNavHref, NAV_ICONS, type NavItem } from './navIcons';

export type { NavIcon, NavItem } from './navIcons';

/** Stable tab positions and visible destinations, including on narrow screens. */
export function BottomTabBar({ items, label }: { items: NavItem[]; label: string }) {
  const pathname = usePathname();
  const current = activeNavHref(items, pathname);
  // The tab tapped last opens straight away; once the page has changed, the address decides again
  // (also after the browser's Back button returns to the page the tap was made on).
  const [tapped, setTapped] = useState<{ href: string; from: string } | null>(null);
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setTapped(null);
  }
  const activeHref = tapped && tapped.from === pathname ? tapped.href : current;
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 mobile-dock lg:hidden">
      <nav aria-label={label} className="mx-auto max-w-md">
        <ul
          className="tab-bar"
          style={{ '--tabs': items.length } as CSSProperties}
        >
          {items.map((item) => {
            const active = item.href === activeHref;
            const Icon = NAV_ICONS[item.icon];
            return (
              <li key={item.href} className="min-w-0 flex-none">
                <Link
                  href={item.href}
                  aria-current={item.href === current ? 'page' : undefined}
                  data-open={active ? 'true' : undefined}
                  className="tab"
                  onClick={() => setTapped({ href: item.href, from: pathname })}
                >
                  <Icon aria-hidden size={22} animate={active} initial={false} />
                  <span className="tab-word">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
