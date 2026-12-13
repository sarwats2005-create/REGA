'use client';

import { useId, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { GraduationCap, PenLine } from 'lucide-react';
import { Avatar } from '@/components/admin/Avatar';
import { SaveBar } from '@/components/admin/SaveBar';
import { SectionCard } from '@/components/admin/SectionCard';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { NameField } from '@/components/ui/NameField';
import { Notice } from '@/components/ui/Notice';
import { useRouter } from '@/i18n/navigation';
import { saveParent } from '@/lib/actions/parents';
import type { ActionFail } from '@/lib/actions/result';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';
import { gradeText } from '@/lib/grades';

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
  avatar: string | null;
}

/** Add or change a parent: phone (their login), name, and which children they see. */
export function ParentForm({ parent, students, preselect }: { parent?: ParentValues; students: StudentOption[]; preselect?: string }) {
  const t = useTranslations('parents');
  const tc = useTranslations('common');
  const tr = useTranslations();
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
  const formId = useId();

  // What is saved now, to know if anything changed (edit only) and to undo.
  const [base, setBase] = useState({ phone, fullName, chosen });
  const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((id) => b.has(id));
  const dirty = !isNew && (phone !== base.phone || fullName !== base.fullName || !sameSet(chosen, base.chosen));
  function undo() {
    setPhone(base.phone);
    setFullName(base.fullName);
    setChosen(base.chosen);
    setProblem(null);
  }

  function toggle(id: string) {
    setSaved(false);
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
        setBase({ phone, fullName, chosen });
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
  // Children saved with this parent first, then the rest (rows do not jump while ticking).
  const list = [...students]
    .sort((a, b) => Number(base.chosen.has(b.id)) - Number(base.chosen.has(a.id)))
    .filter((s) => !q || `${s.fullName} ${gradeText(tr, s.grade)}`.toLowerCase().includes(q));
  const err = (field: string) => fieldError(problem, field, errorText);
  const general = problem && !problem.field ? errorText(problem) : null;

  return (
    <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <SectionCard icon={<PenLine className="size-4" />} title={t('details')}>
        <NameField
          label={t('name')}
          value={fullName}
          error={err('fullName')}
          onValue={(value) => {
            setSaved(false);
            setFullName(value);
          }}
        />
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
          onChange={(e) => {
            setSaved(false);
            setPhone(e.target.value);
          }}
        />
      </SectionCard>

      <SectionCard
        icon={<GraduationCap className="size-4" />}
        title={t('children')}
        action={<span className="text-sm text-muted">{t('childrenHint', { count: chosen.size })}</span>}
      >
        {err('children') ? (
          <p role="alert" className="text-sm font-semibold text-bad">
            {err('children')}
          </p>
        ) : null}
        {students.length === 0 ? <p className="text-muted">{t('noStudents')}</p> : null}
        {students.length > 8 ? <Field label={tc('search')} type="search" value={query} onChange={(e) => setQuery(e.target.value)} /> : null}
        <ul className="rows-in-card max-h-[28rem] overflow-y-auto">
          {list.map((student) => (
            <li key={student.id}>
              <label className="pick-row">
                <Avatar kind="student" id={student.id} avatar={student.avatar} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{student.fullName}</span>
                  <span className="block truncate text-sm text-muted">{gradeText(tr, student.grade)}</span>
                </span>
                <input type="checkbox" className="tick" checked={chosen.has(student.id)} onChange={() => toggle(student.id)} />
              </label>
            </li>
          ))}
        </ul>
      </SectionCard>

      {general ? <Notice tone="error">{general}</Notice> : null}
      {isNew ? (
        <Button type="submit" size="lg" block loading={busy}>
          {busy ? tc('saving') : t('addButton')}
        </Button>
      ) : (
        <SaveBar formId={formId} dirty={dirty} busy={busy} saved={saved} onUndo={undo} />
      )}
    </form>
  );
}
