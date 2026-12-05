'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { GraduationCap } from 'lucide-react';
import { Field } from '@/components/ui/Field';
import { ListRow } from '@/components/ui/ListRow';
import { Pill } from '@/components/ui/Pill';

export interface StudentRow {
  id: string;
  fullName: string;
  grade: string;
  active: boolean;
  hasHome: boolean;
  parents: number;
}

type Filter = 'all' | 'noHome' | 'off';

export function StudentList({ students }: { students: StudentRow[] }) {
  const t = useTranslations('students');
  const tc = useTranslations('common');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const counts = {
    all: students.filter((s) => s.active).length,
    noHome: students.filter((s) => s.active && !s.hasHome).length,
    off: students.filter((s) => !s.active).length,
  };
  const q = query.trim().toLowerCase();
  const shown = students.filter((s) => {
    if (filter === 'all' && !s.active) return false;
    if (filter === 'noHome' && (!s.active || s.hasHome)) return false;
    if (filter === 'off' && s.active) return false;
    return !q || `${s.fullName} ${s.grade}`.toLowerCase().includes(q);
  });

  const chips: { key: Filter; label: string }[] = [
    { key: 'all', label: t('filterAll', { count: counts.all }) },
    { key: 'noHome', label: t('filterNoHome', { count: counts.noHome }) },
    ...(counts.off > 0 ? [{ key: 'off' as const, label: t('filterOff', { count: counts.off }) }] : []),
  ];

  return (
    <div className="flex flex-col gap-3">
      <Field label={tc('search')} type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label={t('filterLabel')}>
        {chips.map((chip) => (
          <button key={chip.key} type="button" className="chip" aria-pressed={filter === chip.key} onClick={() => setFilter(chip.key)}>
            {chip.label}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="py-6 text-center text-muted">{tc('noMatches')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((student) => (
            <li key={student.id}>
              <ListRow
                href={`/admin/students/${student.id}`}
                icon={<GraduationCap className="size-5" />}
                tone={student.hasHome ? 'brand' : 'orange'}
                muted={!student.active}
                title={student.fullName}
                subtitle={[
                  student.grade ? t('gradeShort', { grade: student.grade }) : null,
                  t('parentsCount', { count: student.parents }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                end={
                  !student.active ? (
                    <Pill>{tc('off')}</Pill>
                  ) : !student.hasHome ? (
                    <Pill tone="orange">{t('noHome')}</Pill>
                  ) : null
                }
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
