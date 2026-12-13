'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { GraduationCap, House, TriangleAlert, UserX } from 'lucide-react';
import { AddLink } from '@/components/admin/AddLink';
import { Avatar } from '@/components/admin/Avatar';
import { RowLink } from '@/components/admin/RowLink';
import { SearchPill } from '@/components/admin/SearchPill';
import { ArrowRight01 } from '@/components/icons/animated';
import { Pill } from '@/components/ui/Pill';
import { Link } from '@/i18n/navigation';
import { gradeText } from '@/lib/grades';

export interface StudentRow {
  id: string;
  fullName: string;
  grade: string;
  active: boolean;
  hasHome: boolean;
  /** Something to fix (owner 2026-12-12): a name not in English capitals, or no Boy/Girl yet. */
  fix: 'name' | 'gender' | 'grade' | null;
  /** Linked parents: name (may be empty) and the phone, ready to show. */
  parents: StudentParent[];
  routes: string[];
  avatar: string | null;
}

export interface StudentParent {
  name: string;
  phone: string;
}

type Filter = 'all' | 'fix' | 'noHome' | 'noParent' | 'off';

/** Students: search + Add on one line, filter chips, then one card of rows (phone) or a table (computer). */
export function StudentList({ students }: { students: StudentRow[] }) {
  const t = useTranslations('students');
  const tc = useTranslations('common');
  const tr = useTranslations();
  const classText = (s: StudentRow) => gradeText(tr, s.grade);
  const fixText = (fix: NonNullable<StudentRow['fix']>) =>
    fix === 'name' ? tc('fixName') : fix === 'gender' ? t('genderMissing') : t('gradeMissing');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const active = students.filter((s) => s.active);
  const counts: Record<Filter, number> = {
    all: active.length,
    fix: active.filter((s) => s.fix).length,
    noHome: active.filter((s) => !s.hasHome).length,
    noParent: active.filter((s) => s.parents.length === 0).length,
    off: students.length - active.length,
  };
  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  const shown = students.filter((s) => {
    if (filter === 'off' ? s.active : !s.active) return false;
    if (filter === 'fix' && !s.fix) return false;
    if (filter === 'noHome' && s.hasHome) return false;
    if (filter === 'noParent' && s.parents.length > 0) return false;
    if (!q) return true;
    if (`${s.fullName} ${classText(s)} ${s.parents.map((p) => p.name).join(' ')}`.toLowerCase().includes(q)) return true;
    return digits.length >= 3 && s.parents.some((p) => p.phone.replace(/\D/g, '').includes(digits.replace(/^0/, '')));
  });

  const chips: { key: Filter; label: string }[] = [
    { key: 'all', label: t('chipAll') },
    ...(counts.fix > 0 ? [{ key: 'fix' as const, label: t('chipFix') }] : []),
    ...(counts.noHome > 0 ? [{ key: 'noHome' as const, label: t('noHome') }] : []),
    ...(counts.noParent > 0 ? [{ key: 'noParent' as const, label: t('chipNoParent') }] : []),
    ...(counts.off > 0 ? [{ key: 'off' as const, label: tc('off') }] : []),
  ];

  // "Sara Ahmed", or "Sara Ahmed +1" with two parents; the phone when a parent has no name.
  const parentText = (s: StudentRow) => {
    const first = s.parents[0];
    if (!first) return t('parentsCount', { count: 0 });
    const label = first.name || first.phone;
    return s.parents.length > 1 ? `${label} +${s.parents.length - 1}` : label;
  };
  // Phone rows (owner 2026-12-12): the first problem as a round icon on the avatar, its words for screen readers.
  const badge = (s: StudentRow) => {
    if (!s.active) return null;
    const [label, Icon] = s.fix
      ? ([fixText(s.fix), TriangleAlert] as const)
      : s.parents.length === 0
        ? ([t('chipNoParent'), UserX] as const)
        : !s.hasHome
          ? ([t('noHome'), House] as const)
          : [null, null];
    if (!label || !Icon) return null;
    return (
      <span className="row-badge" data-tone="orange" role="img" aria-label={label}>
        <Icon aria-hidden className="size-3" strokeWidth={3} />
      </span>
    );
  };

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
                  wrap
                  lead={<Avatar kind="student" id={s.id} avatar={s.avatar} />}
                  badge={badge(s)}
                  title={s.fullName}
                  subtitle={<bdi className={s.parents.length ? undefined : 'text-warn'}>{parentText(s)}</bdi>}
                  end={
                    !s.active ? (
                      <Pill>{tc('off')}</Pill>
                    ) : s.fix === 'grade' ? null : (
                      <span className="count-chip" role="img" aria-label={classText(s)}>
                        <GraduationCap aria-hidden className="size-4" />
                        <span className="num">{s.grade}</span>
                      </span>
                    )
                  }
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
                        {s.active && s.fix ? <Pill tone="orange">{fixText(s.fix)}</Pill> : null}
                      </span>
                    </td>
                    <td className={s.fix === 'grade' ? 'text-warn' : 'text-muted'}>{classText(s)}</td>
                    <td>
                      {s.parents.length === 0 ? (
                        <span className="text-warn">{t('parentsCount', { count: 0 })}</span>
                      ) : (
                        <span className="flex flex-col">
                          <bdi className="font-medium">{parentText(s)}</bdi>
                          {s.parents[0]?.phone ? <bdi className="num text-sm text-muted">{s.parents[0].phone}</bdi> : null}
                        </span>
                      )}
                    </td>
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
