'use client';

import { Bus } from 'lucide-react';
import { AnimateIcon } from '@/components/icons/animated';
import { Link, usePathname } from '@/i18n/navigation';
import { activeNavHref, NAV_ICONS, type NavItem } from './navIcons';

/** Computer side menu (1024 px and wider): app name, every section with icon + word, Account at the bottom. */
export function SideNav({ items, bottom, label, appName }: { items: NavItem[]; bottom: NavItem; label: string; appName: string }) {
  const pathname = usePathname();
  const current = activeNavHref([...items, bottom], pathname);
  const row = (item: NavItem) => {
    const Icon = NAV_ICONS[item.icon];
    const active = item.href === current;
    return (
      <li key={item.href}>
        <AnimateIcon animateOnHover asChild>
          <Link href={item.href} aria-current={active ? 'page' : undefined} className="side-link">
            <Icon aria-hidden size={22} animate={active} initial={false} />
            <span className="truncate">{item.label}</span>
          </Link>
        </AnimateIcon>
      </li>
    );
  };
  return (
    <aside className="side-nav fixed inset-y-0 start-0 z-30 hidden w-64 flex-col gap-6 overflow-y-auto border-e border-line px-4 pb-6 pt-6 lg:flex">
      <div className="flex items-center gap-3 px-2">
        <span aria-hidden className="icon-tile" data-tone="brand">
          <Bus className="size-5" />
        </span>
        <span className="disp text-[1.6rem]">{appName}</span>
      </div>
      <nav aria-label={label} className="flex flex-1 flex-col justify-between gap-4">
        <ul className="flex flex-col gap-1">{items.map(row)}</ul>
        <ul className="flex flex-col gap-1">{row(bottom)}</ul>
      </nav>
    </aside>
  );
}
