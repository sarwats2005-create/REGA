'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { AddLink } from '@/components/admin/AddLink';
import { Avatar } from '@/components/admin/Avatar';
import { RowLink } from '@/components/admin/RowLink';
import { SearchPill } from '@/components/admin/SearchPill';
import { ArrowRight01 } from '@/components/icons/animated';
import { Pill } from '@/components/ui/Pill';
import { Link } from '@/i18n/navigation';

export interface StudentRow {
  id: string;
  fullName: string;
  grade: string;
  active: boolean;
  hasHome: boolean;
  parents: number;
  routes: string[];
  avatar: string | null;
}

type Filter = 'all' | 'noHome' | 'noParent' | 'off';

/** Students: search + Add on one line, filter chips, then one card of rows (phone) or a table (computer). */
export function StudentList({ students }: { students: StudentRow[] }) {
  const t = useTranslations('students');
  const tc = useTranslations('common');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const active = students.filter((s) => s.active);
  const counts: Record<Filter, number> = {
    all: active.length,
    noHome: active.filter((s) => !s.hasHome).length,
    noParent: active.filter((s) => s.parents === 0).length,
    off: students.length - active.length,
  };
  const q = query.trim().toLowerCase();
  const shown = students.filter((s) => {
    if (filter === 'off' ? s.active : !s.active) return false;
    if (filter === 'noHome' && s.hasHome) return false;
    if (filter === 'noParent' && s.parents > 0) return false;
    return !q || `${s.fullName} ${s.grade}`.toLowerCase().includes(q);
  });

  const chips: { key: Filter; label: string }[] = [
    { key: 'all', label: t('chipAll') },
    ...(counts.noHome > 0 ? [{ key: 'noHome' as const, label: t('noHome') }] : []),
    ...(counts.noParent > 0 ? [{ key: 'noParent' as const, label: t('chipNoParent') }] : []),
    ...(counts.off > 0 ? [{ key: 'off' as const, label: tc('off') }] : []),
  ];

  const sub = (s: StudentRow) =>
    [s.grade ? t('gradeShort', { grade: s.grade }) : null, t('parentsCount', { count: s.parents })].filter(Boolean).join(' · ');
  const status = (s: StudentRow) =>
    !s.active ? (
      <Pill>{tc('off')}</Pill>
    ) : s.parents === 0 ? (
      <Pill tone="orange">{t('chipNoParent')}</Pill>
    ) : !s.hasHome ? (
      <Pill tone="orange">{t('noHome')}</Pill>
    ) : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <SearchPill label={tc('search')} placeholder={t('searchPlaceholder')} value={query} onChange={setQuery} />
        <AddLink href="/admin/students/new" short={tc('add')} label={t('add')} />
      </div>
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
        <>
          <ul className="list-card lg:hidden">
            {shown.map((s) => (
              <li key={s.id}>
                <RowLink
                  href={`/admin/students/${s.id}`}
                  lead={<Avatar kind="student" id={s.id} avatar={s.avatar} />}
                  title={s.fullName}
                  subtitle={sub(s)}
                  end={status(s)}
                  muted={!s.active}
                />
              </li>
            ))}
          </ul>
          <div className="list-card hidden lg:block">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">{t('colName')}</th>
                  <th scope="col">{t('colClass')}</th>
                  <th scope="col">{t('colParents')}</th>
                  <th scope="col">{t('colHome')}</th>
                  <th scope="col">{t('colRoute')}</th>
                  <th scope="col">
                    <span className="sr-only">{t('details')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => (
                  <tr key={s.id} className={s.active ? '' : 'opacity-60'}>
                    <td>
                      <span className="flex items-center gap-3">
                        <Avatar kind="student" id={s.id} avatar={s.avatar} size="sm" />
                        <Link href={`/admin/students/${s.id}`} className="row-link font-medium">
                          {s.fullName}
                        </Link>
                      </span>
                    </td>
                    <td className="text-muted">{s.grade || '—'}</td>
                    <td className={s.parents === 0 ? 'text-warn' : 'text-muted'}>{t('parentsCount', { count: s.parents })}</td>
                    <td>
                      {!s.active ? (
                        <Pill>{tc('off')}</Pill>
                      ) : s.hasHome ? (
                        <Pill tone="green">{t('homeSet')}</Pill>
                      ) : (
                        <Pill tone="orange">{t('noHome')}</Pill>
                      )}
                    </td>
                    <td className="text-muted">{s.routes.length ? s.routes.join('، ') : t('noRoute')}</td>
                    <td className="w-10">
                      <ArrowRight01 aria-hidden size={20} className="text-dove rtl:rotate-180" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
