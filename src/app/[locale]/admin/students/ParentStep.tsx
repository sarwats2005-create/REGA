'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Users } from 'lucide-react';
import { Avatar } from '@/components/admin/Avatar';
import { SearchPill } from '@/components/admin/SearchPill';
import { SectionCard } from '@/components/admin/SectionCard';
import { PlusSign, Search01 } from '@/components/icons/animated';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { looksLikePhone, parentMatches } from '@/lib/parent-search';
import { formatPhone, toE164 } from '@/lib/phone';

export interface ParentOption {
  id: string;
  fullName: string;
  phone: string | null;
  avatar?: string | null;
  /** How many children this parent already has in the school. */
  children?: number;
}

/** Who the new child belongs to: a parent who is already here, or a new one (made in the same save). */
export type ParentChoice = { mode: 'pick'; parentId: string } | { mode: 'new'; phone: string; name: string };

const SHOW_MAX = 8;

/**
 * Step 1 of "add student": find the parent by name or phone, or make a new one right here.
 * A typed phone that is already a parent of this school is offered instead (no double accounts).
 */
export function ParentStep({
  parents,
  value,
  onChange,
  error,
}: {
  parents: ParentOption[];
  value: ParentChoice;
  onChange: (value: ParentChoice) => void;
  error: string | null;
}) {
  const t = useTranslations('students');
  const [query, setQuery] = useState('');
  const hasParents = parents.length > 0;

  const picked = value.mode === 'pick' ? (parents.find((p) => p.id === value.parentId) ?? null) : null;
  const found = useMemo(() => parents.filter((p) => parentMatches(p, query)), [parents, query]);
  const newPhone = value.mode === 'new' ? toE164(value.phone) : null;
  const samePhone = newPhone ? (parents.find((p) => p.phone === newPhone) ?? null) : null;

  function pick(id: string) {
    onChange({ mode: 'pick', parentId: id });
  }
  function startNew() {
    const typed = query.trim();
    onChange({ mode: 'new', phone: looksLikePhone(typed) ? typed : '', name: looksLikePhone(typed) ? '' : typed });
  }

  const childrenText = (p: ParentOption) => (p.children ? t('parentChildren', { count: p.children }) : t('parentNoChildren'));

  return (
    <SectionCard icon={<Users className="size-4" />} title={t('parentStep')} hint={t('parentStepHint')}>
      {picked ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <Avatar kind="parent" id={picked.id} avatar={picked.avatar} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{picked.fullName || t('parentNoName')}</span>
              <span className="block truncate text-sm text-muted">
                {picked.phone ? <bdi className="num">{formatPhone(picked.phone)}</bdi> : null}
                {picked.phone ? ' · ' : null}
                {childrenText(picked)}
              </span>
            </span>
          </div>
          <Notice tone="info">{t('parentPickedNote')}</Notice>
          <Button variant="secondary" icon={<Search01 aria-hidden size={20} />} onClick={() => onChange({ mode: 'pick', parentId: '' })}>
            {t('parentChange')}
          </Button>
        </div>
      ) : value.mode === 'pick' ? (
        <div className="flex flex-col gap-3">
          <SearchPill label={t('parentSearch')} placeholder={t('parentSearchPlaceholder')} value={query} onChange={setQuery} />
          {found.length > 0 ? (
            <ul className="rows-in-card" aria-label={t('parentSearch')}>
              {found.slice(0, SHOW_MAX).map((p) => (
                <li key={p.id}>
                  <button type="button" className="list-row w-full text-start" onClick={() => pick(p.id)}>
                    <Avatar kind="parent" id={p.id} avatar={p.avatar} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{p.fullName || t('parentNoName')}</span>
                      <span className="block truncate text-sm text-muted">
                        {p.phone ? <bdi className="num">{formatPhone(p.phone)}</bdi> : null}
                        {p.phone ? ' · ' : null}
                        {childrenText(p)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">{t('parentNotFound')}</p>
          )}
          {found.length > SHOW_MAX ? <p className="text-sm text-muted">{t('parentMore', { count: found.length - SHOW_MAX })}</p> : null}
          {error ? (
            <p role="alert" className="text-sm font-semibold text-bad">
              {error}
            </p>
          ) : null}
          <button type="button" className="add-row" onClick={startNew}>
            <PlusSign aria-hidden size={20} />
            {t('parentNew')}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <Field
            label={t('parentPhone')}
            hint={t('parentPhoneHint')}
            type="tel"
            inputMode="tel"
            ltr
            autoComplete="off"
            placeholder="0750 123 4567"
            value={value.phone}
            error={samePhone ? null : error}
            onChange={(e) => onChange({ ...value, phone: e.target.value })}
          />
          {samePhone ? (
            <Notice
              tone="warn"
              action={
                <Button size="sm" variant="secondary" onClick={() => pick(samePhone.id)}>
                  {t('parentUseThis')}
                </Button>
              }
            >
              {t('parentPhoneKnown', { name: samePhone.fullName || t('parentNoName') })}
            </Notice>
          ) : null}
          <Field
            label={t('parentName')}
            value={value.name}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
            autoComplete="off"
            maxLength={120}
          />
          <p className="text-sm text-muted">{t('parentNewNote')}</p>
          {hasParents ? (
            <button type="button" className="add-row" onClick={() => onChange({ mode: 'pick', parentId: '' })}>
              <Search01 aria-hidden size={20} />
              {t('parentFindInstead')}
            </button>
          ) : null}
        </div>
      )}
    </SectionCard>
  );
}
