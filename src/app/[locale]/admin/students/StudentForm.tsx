'use client';

import { useId, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { House, PenLine, Users } from 'lucide-react';
import { SaveBar } from '@/components/admin/SaveBar';
import { SectionCard } from '@/components/admin/SectionCard';
import { PinPicker } from '@/components/map/PinPicker';
import { Button } from '@/components/ui/Button';
import { Field, SelectField, TextAreaField } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { useRouter } from '@/i18n/navigation';
import type { ActionFail } from '@/lib/actions/result';
import { saveStudent } from '@/lib/actions/students';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';
import type { LatLng } from '@/lib/map/cities';

export interface StudentValues {
  id: string;
  fullName: string;
  grade: string;
  addressNote: string;
  home: LatLng | null;
}

export interface ParentOption {
  id: string;
  fullName: string;
  phone: string | null;
}

/** Add or change a student: name, class, home pin on the map, and (when adding) a parent. */
export function StudentForm({
  student,
  fallbackCenter,
  parents = [],
  presetParentId = null,
}: {
  student?: StudentValues;
  fallbackCenter: LatLng;
  parents?: ParentOption[];
  presetParentId?: string | null;
}) {
  const t = useTranslations('students');
  const tc = useTranslations('common');
  const errorText = useErrorText();
  const router = useRouter();
  const isNew = !student;

  const [fullName, setFullName] = useState(student?.fullName ?? '');
  const [grade, setGrade] = useState(student?.grade ?? '');
  const [addressNote, setAddressNote] = useState(student?.addressNote ?? '');
  const [home, setHome] = useState<LatLng | null>(student?.home ?? null);
  const hasParents = parents.length > 0;
  const preset = presetParentId && parents.some((p) => p.id === presetParentId) ? presetParentId : '';
  const [parentMode, setParentMode] = useState<'existing' | 'new'>(hasParents ? 'existing' : 'new');
  const [parentId, setParentId] = useState(preset);
  const [parentPhone, setParentPhone] = useState('');
  const [parentName, setParentName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const [saved, setSaved] = useState(false);
  const formId = useId();

  // What is saved now, to know if anything changed (edit only) and to undo.
  const [base, setBase] = useState({ fullName, grade, addressNote, home });
  const dirty =
    !isNew &&
    (fullName !== base.fullName ||
      grade !== base.grade ||
      addressNote !== base.addressNote ||
      home?.lat !== base.home?.lat ||
      home?.lng !== base.home?.lng);
  function undo() {
    setFullName(base.fullName);
    setGrade(base.grade);
    setAddressNote(base.addressNote);
    setHome(base.home);
    setProblem(null);
  }
  function edit<T>(set: (value: T) => void) {
    return (value: T) => {
      set(value);
      setSaved(false);
    };
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    setSaved(false);
    try {
      const result = await saveStudent({
        id: student?.id ?? null,
        fullName,
        grade,
        addressNote,
        home,
        ...(isNew && parentMode === 'existing' ? { parentId: parentId || null } : {}),
        ...(isNew && parentMode === 'new' ? { parentPhone, parentName } : {}),
      });
      if (!result.ok) {
        setProblem(result);
        return;
      }
      if (isNew) router.push(`/admin/students/${result.data.id}`);
      else {
        setBase({ fullName, grade, addressNote, home });
        setSaved(true);
        router.refresh();
      }
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(false);
    }
  }

  const err = (field: string) => fieldError(problem, field, errorText);
  const general = problem && !problem.field ? errorText(problem) : null;

  return (
    <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <SectionCard icon={<PenLine className="size-4" />} title={t('details')}>
        <div className="grid grid-cols-[1fr_6.5rem] items-start gap-3">
          <Field
            label={t('name')}
            hint={t('nameHint')}
            value={fullName}
            error={err('fullName')}
            onChange={(e) => edit(setFullName)(e.target.value)}
            autoComplete="off"
          />
          <Field label={t('colClass')} value={grade} onChange={(e) => edit(setGrade)(e.target.value)} autoComplete="off" maxLength={20} />
        </div>
      </SectionCard>

      <SectionCard icon={<House className="size-4" />} title={t('home')} hint={t('homeHint')}>
        <PinPicker value={home} onChange={edit(setHome)} fallbackCenter={home ?? fallbackCenter} />
        {err('home') ? <p className="text-sm font-semibold text-bad">{err('home')}</p> : null}
        <TextAreaField
          label={t('addressNote')}
          hint={t('addressNoteHint')}
          value={addressNote}
          maxLength={300}
          onChange={(e) => edit(setAddressNote)(e.target.value)}
        />
      </SectionCard>

      {isNew ? (
        <SectionCard icon={<Users className="size-4" />} title={t('parentSection')} hint={t('parentSectionHint')}>
          <div className="flex flex-col gap-4">
            {hasParents ? (
              <div className="segmented" role="group" aria-label={t('parentSection')}>
                <button type="button" aria-pressed={parentMode === 'existing'} onClick={() => setParentMode('existing')}>
                  {t('parentExisting')}
                </button>
                <button type="button" aria-pressed={parentMode === 'new'} onClick={() => setParentMode('new')}>
                  {t('parentNew')}
                </button>
              </div>
            ) : null}
            {parentMode === 'existing' ? (
              <SelectField
                label={t('parentPick')}
                value={parentId}
                error={err('parentPhone')}
                onChange={(e) => setParentId(e.target.value)}
                options={[
                  { value: '', label: t('parentPickPlaceholder') },
                  ...parents.map((p) => ({ value: p.id, label: p.phone ? `${p.fullName || p.phone} · \u2066${p.phone}\u2069` : p.fullName })),
                ]}
              />
            ) : (
              <>
                <Field
                  label={t('parentPhone')}
                  hint={t('parentPhoneHint')}
                  type="tel"
                  inputMode="tel"
                  ltr
                  autoComplete="off"
                  placeholder="0750 123 4567"
                  value={parentPhone}
                  error={err('parentPhone')}
                  onChange={(e) => setParentPhone(e.target.value)}
                />
                <Field label={t('parentName')} value={parentName} onChange={(e) => setParentName(e.target.value)} autoComplete="off" />
              </>
            )}
          </div>
        </SectionCard>
      ) : null}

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
