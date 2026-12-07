'use client';

import { useState, type CSSProperties } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Link, usePathname } from '@/i18n/navigation';
import { activeNavHref, NAV_ICONS, type NavItem } from './navIcons';

export type { NavIcon, NavItem } from './navIcons';

/**
 * Floating bottom tab bar (phones and tablets; computers get the side menu). Only the open tab shows its
 * word, in a lime pill; the others are icons. A tapped tab opens at once with a smooth slide, before the next
 * page has loaded. Every word stays in the page for screen readers. "Reduce motion" = no slide.
 */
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
  const reduce = useReducedMotion();
  const slide = reduce ? { duration: 0 } : { type: 'spring' as const, stiffness: 420, damping: 36 };

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">
      <nav aria-label={label} className="mx-auto max-w-md">
        <ul
          className="tab-bar flex items-center justify-between gap-0.5 rounded-full p-1.5"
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
                  <motion.span
                    className="tab-label"
                    initial={false}
                    animate={{ width: active ? 'auto' : 0, opacity: active ? 1 : 0 }}
                    transition={slide}
                  >
                    <span className="tab-word">{item.label}</span>
                  </motion.span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
