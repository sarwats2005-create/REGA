'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { School } from 'lucide-react';
import { Field } from '@/components/ui/Field';
import { ListRow } from '@/components/ui/ListRow';
import { Pill } from '@/components/ui/Pill';

export interface SchoolRow {
  id: string;
  name: string;
  city: string;
  bus_limit: number;
  bus_count: number;
  student_count: number;
  active: boolean;
}

export function SchoolList({ schools }: { schools: SchoolRow[] }) {
  const t = useTranslations('owner');
  const tc = useTranslations('common');
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q ? schools.filter((s) => `${s.name} ${s.city}`.toLowerCase().includes(q)) : schools;

  return (
    <div className="flex flex-col gap-3">
      {schools.length > 5 ? (
        <Field label={tc('search')} type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
      ) : null}
      {shown.length === 0 ? (
        <p className="py-6 text-center text-muted">{tc('noMatches')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((school) => (
            <li key={school.id}>
              <ListRow
                href={`/owner/schools/${school.id}`}
                icon={<School className="size-5" />}
                title={school.name}
                muted={!school.active}
                subtitle={`${school.city || t('noCity')} · ${t('busesUsed', { count: school.bus_count, limit: school.bus_limit })}`}
                end={<Pill tone={school.active ? 'green' : 'gray'}>{school.active ? tc('on') : tc('off')}</Pill>}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
