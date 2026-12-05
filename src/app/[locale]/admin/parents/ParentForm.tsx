'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { GraduationCap, Users } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { useRouter } from '@/i18n/navigation';
import { saveParent } from '@/lib/actions/parents';
import type { ActionFail } from '@/lib/actions/result';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';

export interface ParentValues {
  id: string;
  fullName: string;
  phone: string;
  studentIds: string[];
}

export interface StudentOption {
  id: string;
  fullName: string;
  grade: string;
}

/** Add or change a parent: phone (their login), name, and which children they see. */
export function ParentForm({
  parent,
  students,
  preselect,
}: {
  parent?: ParentValues;
  students: StudentOption[];
  preselect?: string;
}) {
  const t = useTranslations('parents');
  const tc = useTranslations('common');
  const errorText = useErrorText();
  const router = useRouter();
  const isNew = !parent;

  const [phone, setPhone] = useState(parent?.phone ?? '');
  const [fullName, setFullName] = useState(parent?.fullName ?? '');
  const [chosen, setChosen] = useState<Set<string>>(new Set(parent?.studentIds ?? (preselect ? [preselect] : [])));
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const [saved, setSaved] = useState(false);

  function toggle(id: string) {
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    setSaved(false);
    try {
      const result = await saveParent({ id: parent?.id ?? null, fullName, phone, studentIds: [...chosen] });
      if (!result.ok) {
        setProblem(result);
        return;
      }
      if (isNew) router.push(`/admin/parents/${result.data.id}`);
      else {
        setSaved(true);
        router.refresh();
      }
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(false);
    }
  }

  const q = query.trim().toLowerCase();
  // Chosen children first, then the rest.
  const list = [...students]
    .sort((a, b) => Number(chosen.has(b.id)) - Number(chosen.has(a.id)))
    .filter((s) => !q || `${s.fullName} ${s.grade}`.toLowerCase().includes(q));
  const err = (field: string) => fieldError(problem, field, errorText);
  const general = problem && !problem.field ? errorText(problem) : null;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <Card>
        <CardHeader icon={<Users className="size-5" />} tone="purple" title={t('details')} />
        <div className="mt-4 flex flex-col gap-4">
          <Field
            label={t('phone')}
            hint={t('phoneHint')}
            type="tel"
            inputMode="tel"
            ltr
            autoComplete="off"
            placeholder="0750 123 4567"
            value={phone}
            error={err('phone')}
            onChange={(e) => setPhone(e.target.value)}
          />
          <Field label={t('name')} value={fullName} error={err('fullName')} onChange={(e) => setFullName(e.target.value)} autoComplete="off" />
        </div>
      </Card>

      <Card>
        <CardHeader
          icon={<GraduationCap className="size-5" />}
          title={t('children')}
          hint={t('childrenHint', { count: chosen.size })}
        />
        <div className="mt-4 flex flex-col gap-2">
          {err('children') ? (
            <p role="alert" className="text-sm font-semibold text-bad">
              {err('children')}
            </p>
          ) : null}
          {students.length === 0 ? <p className="text-muted">{t('noStudents')}</p> : null}
          {students.length > 8 ? (
            <Field label={tc('search')} type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
          ) : null}
          <ul className="flex max-h-[26rem] flex-col gap-2 overflow-y-auto p-0.5">
            {list.map((student) => (
              <li key={student.id}>
                <label className="check-row">
                  <input type="checkbox" checked={chosen.has(student.id)} onChange={() => toggle(student.id)} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{student.fullName}</span>
                  {student.grade ? <span className="text-sm text-muted">{student.grade}</span> : null}
                </label>
              </li>
            ))}
          </ul>
        </div>
      </Card>

      {general ? <Notice tone="error">{general}</Notice> : null}
      {saved ? <Notice tone="success">{tc('saved')}</Notice> : null}
      <Button type="submit" size="lg" block loading={busy}>
        {busy ? tc('saving') : isNew ? t('addButton') : tc('save')}
      </Button>
    </form>
  );
}
