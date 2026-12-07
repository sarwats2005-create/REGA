'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Avatar } from '@/components/admin/Avatar';
import { AnimateIcon, ArrowRight01 } from '@/components/icons/animated';
import { Pill } from '@/components/ui/Pill';
import { Link } from '@/i18n/navigation';
import type { RouteType } from '@/types/database';

export interface RouteRow {
  id: string;
  name: string;
  type: RouteType;
  startTime: string;
  active: boolean;
  stops: number;
  plate: string | null;
  driver: { id: string; name: string; avatar: string | null } | null;
}

type Filter = 'all' | 'morning' | 'afternoon' | 'needsWork' | 'off';

/** Something is missing before the bus can run this route. */
const needsWork = (r: RouteRow) => r.stops === 0 || !r.plate || !r.driver;

/** Routes as cards with the start time big, so the school day reads from top to bottom. */
export function RouteList({ routes }: { routes: RouteRow[] }) {
  const t = useTranslations('routes');
  const tc = useTranslations('common');
  const [filter, setFilter] = useState<Filter>('all');

  const active = routes.filter((r) => r.active);
  const counts: Record<Filter, number> = {
    all: active.length,
    morning: active.filter((r) => r.type === 'morning').length,
    afternoon: active.filter((r) => r.type === 'afternoon').length,
    needsWork: active.filter(needsWork).length,
    off: routes.length - active.length,
  };
  const shown = routes.filter((r) => {
    if (filter === 'off') return !r.active;
    if (!r.active) return filter === 'all';
    if (filter === 'morning' || filter === 'afternoon') return r.type === filter;
    if (filter === 'needsWork') return needsWork(r);
    return true;
  });

  const chips: { key: Filter; label: string }[] = [
    { key: 'all', label: t('chipAll') },
    ...(counts.morning > 0 && counts.afternoon > 0
      ? [
          { key: 'morning' as const, label: t('types.morning') },
          { key: 'afternoon' as const, label: t('types.afternoon') },
        ]
      : []),
    ...(counts.needsWork > 0 ? [{ key: 'needsWork' as const, label: t('chipNeedsWork') }] : []),
    ...(counts.off > 0 ? [{ key: 'off' as const, label: tc('off') }] : []),
  ];

  const status = (r: RouteRow) =>
    !r.active ? (
      <Pill>{tc('off')}</Pill>
    ) : r.stops === 0 ? (
      <Pill tone="orange">{t('stopsCount', { count: 0 })}</Pill>
    ) : (
      <Pill>{t('stopsCount', { count: r.stops })}</Pill>
    );

  return (
    <div className="flex flex-col gap-3">
      {chips.length > 1 ? (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0" role="group" aria-label={t('filterLabel')}>
          {chips.map((chip) => (
            <button key={chip.key} type="button" className="chip" aria-pressed={filter === chip.key} onClick={() => setFilter(chip.key)}>
              {chip.label} <b className="num">{counts[chip.key]}</b>
            </button>
          ))}
        </div>
      ) : null}

      {shown.length === 0 ? (
        <p className="py-6 text-center text-muted">{tc('noMatches')}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {shown.map((r) => (
            <li key={r.id}>
              <AnimateIcon animateOnHover animateOnTap asChild>
                <Link href={`/admin/routes/${r.id}`} className={`surface route-card ${r.active ? '' : 'opacity-60'}`}>
                  <span className="route-time">
                    <span className="disp num">{r.startTime}</span>
                    <span>{t(`types.${r.type}`)}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 font-semibold break-words">{r.name}</span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {status(r)}
                      {r.plate ? <span className="plate num">{r.plate}</span> : r.active ? <Pill tone="orange">{t('noBus')}</Pill> : null}
                      {!r.driver && r.active ? <Pill tone="orange">{t('noDriver')}</Pill> : null}
                    </span>
                  </span>
                  {r.driver ? (
                    <>
                      <Avatar kind="driver" id={r.driver.id} avatar={r.driver.avatar} size="sm" />
                      <span className="sr-only">{r.driver.name}</span>
                    </>
                  ) : null}
                  <ArrowRight01 aria-hidden size={20} className="flex-none text-dove rtl:rotate-180" />
                </Link>
              </AnimateIcon>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
