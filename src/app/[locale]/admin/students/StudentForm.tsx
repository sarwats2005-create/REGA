'use client';

import { useId, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { ExternalLink, House, PenLine, Users } from 'lucide-react';
import { SaveBar } from '@/components/admin/SaveBar';
import { SectionCard } from '@/components/admin/SectionCard';
import { PinPicker } from '@/components/map/PinPicker';
import { Button } from '@/components/ui/Button';
import { Field, SelectField, TextAreaField } from '@/components/ui/Field';
import { NameField } from '@/components/ui/NameField';
import { Notice } from '@/components/ui/Notice';
import { Link, useRouter } from '@/i18n/navigation';
import type { ActionFail } from '@/lib/actions/result';
import { saveStudent } from '@/lib/actions/students';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';
import type { LatLng } from '@/lib/map/cities';
import { GENDERS, type Gender } from '@/types/database';

export interface StudentValues {
  id: string;
  fullName: string;
  grade: string;
  /** Null only for an old student saved before gender was asked (shows "Gender missing"). */
  gender: Gender | null;
  addressNote: string;
  home: LatLng | null;
}

export interface ParentOption {
  id: string;
  fullName: string;
  phone: string | null;
}

/**
 * Add or change a student: name, class, Boy/Girl, home pin, and (when adding) the ONE parent
 * (owner 2026-12-12). The same child twice is refused with a button to open the one already saved.
 */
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
  const [gender, setGender] = useState<Gender | null>(student?.gender ?? null);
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
  const genderId = useId();

  // What is saved now, to know if anything changed (edit only) and to undo.
  const [base, setBase] = useState({ fullName, grade, gender, addressNote, home });
  const dirty =
    !isNew &&
    (fullName !== base.fullName ||
      grade !== base.grade ||
      gender !== base.gender ||
      addressNote !== base.addressNote ||
      home?.lat !== base.home?.lat ||
      home?.lng !== base.home?.lng);
  function undo() {
    setFullName(base.fullName);
    setGrade(base.grade);
    setGender(base.gender);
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
    if (!gender) {
      setProblem({ ok: false, error: 'genderRequired', field: 'gender' });
      return;
    }
    setBusy(true);
    setProblem(null);
    setSaved(false);
    try {
      const result = await saveStudent({
        id: student?.id ?? null,
        fullName,
        grade,
        gender,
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
        setBase({ fullName: fullName.trim(), grade, gender, addressNote, home });
        setFullName(fullName.trim());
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
  const duplicateId =
    problem?.error === 'studentDuplicate' && typeof problem.values?.studentId === 'string' ? problem.values.studentId : null;

  return (
    <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <SectionCard icon={<PenLine className="size-4" />} title={t('details')}>
        <NameField label={t('name')} value={fullName} error={err('fullName')} onValue={edit(setFullName)} />
        {duplicateId && duplicateId !== student?.id ? (
          <Link href={`/admin/students/${duplicateId}`} className="add-row">
            <ExternalLink aria-hidden className="size-5" />
            {t('openExisting')}
          </Link>
        ) : null}
        <Field label={t('colClass')} value={grade} onChange={(e) => edit(setGrade)(e.target.value)} autoComplete="off" maxLength={20} />
        <div className="flex flex-col gap-1.5">
          <span id={genderId} className="font-semibold">
            {t('gender')}
          </span>
          <div className="segmented" role="group" aria-labelledby={genderId}>
            {GENDERS.map((g) => (
              <button key={g} type="button" aria-pressed={gender === g} onClick={() => edit(setGender)(g)}>
                {t(`genders.${g}`)}
              </button>
            ))}
          </div>
          {err('gender') ? (
            <p role="alert" className="text-sm font-semibold text-bad">
              {err('gender')}
            </p>
          ) : !gender && !isNew ? (
            <p className="text-sm font-semibold text-warn">{t('genderMissing')}</p>
          ) : null}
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
                  ...parents.map((p) => ({ value: p.id, label: p.phone ? `${p.fullName || p.phone} · ⁦${p.phone}⁩` : p.fullName })),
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
                <NameField label={t('parentName')} value={parentName} error={err('parentName')} onValue={setParentName} />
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
