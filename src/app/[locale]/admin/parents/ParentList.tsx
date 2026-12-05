'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Users } from 'lucide-react';
import { Field } from '@/components/ui/Field';
import { ListRow } from '@/components/ui/ListRow';
import { Pill } from '@/components/ui/Pill';

export interface ParentRow {
  id: string;
  fullName: string;
  phone: string;
  active: boolean;
  children: string[];
}

export function ParentList({ parents }: { parents: ParentRow[] }) {
  const t = useTranslations('parents');
  const tc = useTranslations('common');
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  const shown = parents.filter((p) => {
    if (!q) return true;
    if (`${p.fullName} ${p.children.join(' ')}`.toLowerCase().includes(q)) return true;
    return digits.length >= 3 && p.phone.replace(/\D/g, '').includes(digits.replace(/^0/, ''));
  });

  return (
    <div className="flex flex-col gap-3">
      <Field label={tc('search')} hint={t('searchHint')} type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      {shown.length === 0 ? (
        <p className="py-6 text-center text-muted">{tc('noMatches')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((parent) => (
            <li key={parent.id}>
              <ListRow
                href={`/admin/parents/${parent.id}`}
                icon={<Users className="size-5" />}
                tone="purple"
                muted={!parent.active}
                title={parent.fullName || t('noName')}
                subtitle={
                  <>
                    <bdi className="num">{parent.phone}</bdi>
                    {parent.children.length ? ` · ${parent.children.join('، ')}` : ` · ${t('noChildren')}`}
                  </>
                }
                end={!parent.active ? <Pill>{tc('off')}</Pill> : null}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
