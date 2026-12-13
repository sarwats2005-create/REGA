'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Clock, Users } from 'lucide-react';
import { AddLink } from '@/components/admin/AddLink';
import { Avatar } from '@/components/admin/Avatar';
import { RowLink } from '@/components/admin/RowLink';
import { SearchPill } from '@/components/admin/SearchPill';
import { ArrowRight01 } from '@/components/icons/animated';
import { Pill } from '@/components/ui/Pill';
import { Link } from '@/i18n/navigation';

export interface ParentRow {
  id: string;
  fullName: string;
  phone: string;
  active: boolean;
  /** Picked a PIN on their one-time login link (Phase B). */
  joined: boolean;
  children: ParentChild[];
  avatar: string | null;
}

export interface ParentChild {
  id: string;
  name: string;
  avatar: string | null;
}

type Filter = 'all' | 'noChild' | 'off';

/** Up to 3 small child faces, overlapping, then the number of children. */
function ChildFaces({ items, label }: { items: ParentChild[]; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="face-stack" aria-hidden>
        {items.slice(0, 3).map((c) => (
          <Avatar key={c.id} kind="student" id={c.id} avatar={c.avatar} size="xs" />
        ))}
      </span>
      <span className="num text-sm font-semibold" aria-hidden>
        {items.length}
      </span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** Parents: search + Add on one line, then one card of rows (phone) or a table (computer). */
export function ParentList({ parents }: { parents: ParentRow[] }) {
  const t = useTranslations('parents');
  const tc = useTranslations('common');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const active = parents.filter((p) => p.active);
  const counts: Record<Filter, number> = {
    all: active.length,
    noChild: active.filter((p) => p.children.length === 0).length,
    off: parents.length - active.length,
  };
  const chips: { key: Filter; label: string }[] = [
    { key: 'all', label: t('chipAll') },
    ...(counts.noChild > 0 ? [{ key: 'noChild' as const, label: t('noChildren') }] : []),
    ...(counts.off > 0 ? [{ key: 'off' as const, label: tc('off') }] : []),
  ];
  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  const shown = parents.filter((p) => {
    if (filter === 'off' ? p.active : !p.active) return false;
    if (filter === 'noChild' && p.children.length > 0) return false;
    if (!q) return true;
    if (`${p.fullName} ${p.children.map((c) => c.name).join(' ')}`.toLowerCase().includes(q)) return true;
    return digits.length >= 3 && p.phone.replace(/\D/g, '').includes(digits.replace(/^0/, ''));
  });
  const kids = (p: ParentRow) => (p.children.length ? p.children.map((c) => c.name).join(tc('listSeparator')) : t('noChildren'));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <SearchPill label={tc('search')} placeholder={t('searchHint')} value={query} onChange={setQuery} />
        <AddLink href="/admin/parents/new" short={tc('add')} label={t('add')} />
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
            {shown.map((p) => (
              <li key={p.id}>
                <RowLink
                  href={`/admin/parents/${p.id}`}
                  wrap
                  lead={<Avatar kind="parent" id={p.id} avatar={p.avatar} />}
                  badge={
                    !p.active ? null : p.joined ? (
                      <span className="row-badge" data-tone="green" role="img" aria-label={t('joined')}>
                        <Check aria-hidden className="size-3" strokeWidth={3.5} />
                      </span>
                    ) : (
                      <span className="row-badge" data-tone="orange" role="img" aria-label={t('notJoined')}>
                        <Clock aria-hidden className="size-3" strokeWidth={3} />
                      </span>
                    )
                  }
                  title={p.fullName || t('noName')}
                  subtitle={<bdi className="num">{p.phone}</bdi>}
                  end={
                    !p.active ? (
                      <Pill>{tc('off')}</Pill>
                    ) : (
                      <span
                        className="count-chip"
                        data-tone={p.children.length ? undefined : 'orange'}
                        role="img"
                        aria-label={p.children.length ? t('childrenCount', { count: p.children.length }) : t('noChildren')}
                      >
                        <Users aria-hidden className="size-4" />
                        <span className="num">{p.children.length}</span>
                      </span>
                    )
                  }
                  muted={!p.active}
                />
              </li>
            ))}
          </ul>
          <div className="list-card hidden lg:block">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">{t('name')}</th>
                  <th scope="col">{t('colPhone')}</th>
                  <th scope="col">{t('colChildren')}</th>
                  <th scope="col">
                    <span className="sr-only">{tc('off')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id} className={p.active ? '' : 'opacity-60'}>
                    <td>
                      <span className="flex items-center gap-3">
                        <Avatar kind="parent" id={p.id} avatar={p.avatar} size="sm" />
                        <Link href={`/admin/parents/${p.id}`} className="row-link font-medium">
                          {p.fullName || t('noName')}
                        </Link>
                      </span>
                    </td>
                    <td className="text-muted">
                      <bdi className="num">{p.phone}</bdi>
                    </td>
                    <td className={p.children.length ? 'text-muted' : 'text-warn'}>
                      {p.children.length ? (
                        <span className="flex items-center gap-2">
                          <ChildFaces items={p.children} label={t('childrenCount', { count: p.children.length })} />
                          <span className="min-w-0 truncate">{kids(p)}</span>
                        </span>
                      ) : (
                        kids(p)
                      )}
                    </td>
                    <td className="w-24">
                      <span className="flex items-center justify-end gap-2">
                        {!p.active ? <Pill>{tc('off')}</Pill> : !p.joined ? <Pill tone="orange">{t('notJoined')}</Pill> : null}
                        <ArrowRight01 aria-hidden size={20} className="text-dove rtl:rotate-180" />
                      </span>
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
