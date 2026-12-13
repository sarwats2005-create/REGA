'use client';

import { useId, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Check, CircleCheck, ExternalLink, Plus, Search, UserPlus } from 'lucide-react';
import { InviteBox } from '@/components/admin/InviteBox';
import { SaveBar } from '@/components/admin/SaveBar';
import { GradePicker } from '@/components/admin/GradePicker';
import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/States';
import { Field, TextAreaField } from '@/components/ui/Field';
import { NameField } from '@/components/ui/NameField';
import { Notice } from '@/components/ui/Notice';
import { Link, useRouter } from '@/i18n/navigation';
import type { ActionFail } from '@/lib/actions/result';
import { saveStudent, type AddedParent } from '@/lib/actions/students';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';
import { avatarKey, avatarSrc } from '@/lib/avatars';
import { isGrade } from '@/lib/grades';
import { normalizeDigits } from '@/lib/phone';
import { GENDERS, type Gender } from '@/types/database';

export interface StudentValues {
  id: string;
  fullName: string;
  grade: string;
  /** Null only for an old student saved before gender was asked (shows "Gender missing"). */
  gender: Gender | null;
  addressNote: string;
}

export interface ParentOption {
  id: string;
  fullName: string;
  phone: string | null;
}

/**
 * Add or change a student: name, class, Boy/Girl and (when adding) the ONE parent. The home pin is NOT here:
 * only the parent sets it with their phone (owner rule 2026-12-13, migration 0022); admins only view it.
 * (owner 2026-12-12). The same child twice is refused with a button to open the one already saved.
 * Look (owner 2026-12-13): numbered steps that turn green, a progress bar when adding, Boy/Girl drawings first,
 * the class slider, parent picked by tapping a row (search), the driver note hidden behind "+".
 */
export function StudentForm({
  student,
  parents = [],
  presetParentId = null,
}: {
  student?: StudentValues;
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
  const hasParents = parents.length > 0;
  const preset = presetParentId && parents.some((p) => p.id === presetParentId) ? presetParentId : '';
  const [parentMode, setParentMode] = useState<'existing' | 'new'>(hasParents ? 'existing' : 'new');
  const [parentId, setParentId] = useState(preset);
  const [parentPhone, setParentPhone] = useState('');
  const [parentName, setParentName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const [saved, setSaved] = useState(false);
  // After adding (owner 2026-12-13): "Student added", then the parent's WhatsApp / Viber invite right here.
  const [added, setAdded] = useState<{ id: string; parent: AddedParent | null } | null>(null);
  const [query, setQuery] = useState('');
  const [noteOpen, setNoteOpen] = useState((student?.addressNote ?? '') !== '');
  const formId = useId();
  const genderId = useId();

  // What is saved now, to know if anything changed (edit only) and to undo.
  const [base, setBase] = useState({ fullName, grade, gender, addressNote });
  const dirty =
    !isNew &&
    (fullName !== base.fullName ||
      grade !== base.grade ||
      gender !== base.gender ||
      addressNote !== base.addressNote);
  function undo() {
    setFullName(base.fullName);
    setGrade(base.grade);
    setGender(base.gender);
    setAddressNote(base.addressNote);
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
    if (!isGrade(grade)) {
      setProblem({ ok: false, error: 'gradeRequired', field: 'grade' });
      return;
    }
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
        ...(isNew && parentMode === 'existing' ? { parentId: parentId || null } : {}),
        ...(isNew && parentMode === 'new' ? { parentPhone, parentName } : {}),
      });
      if (!result.ok) {
        setProblem(result);
        return;
      }
      if (isNew) setAdded({ id: result.data.id, parent: result.data.parent ?? null });
      else {
        setBase({ fullName: fullName.trim(), grade, gender, addressNote });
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

  // Steps: who, class, (parent, only when adding), home (the parent sets it). Each turns into a green tick when filled.
  const steps = [
    Boolean(gender) && fullName.trim().length >= 2,
    isGrade(grade),
    ...(isNew ? [parentMode === 'existing' ? Boolean(parentId) : normalizeDigits(parentPhone).replace(/\D/g, '').length >= 7] : []),
    true,
  ];
  const doneCount = steps.filter(Boolean).length;
  const step = (index: number) => ({ number: index + 1, done: steps[index] ?? false });

  // Parent rows: the picked one first, then the matches (name or any part of the number), at most 6.
  const shownParents = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = normalizeDigits(q).replace(/\D/g, '');
    const matches = parents.filter(
      (p) => !q || p.fullName.toLowerCase().includes(q) || (digits.length > 0 && (p.phone ?? '').replace(/\D/g, '').includes(digits)),
    );
    const picked = parents.find((p) => p.id === parentId);
    const rest = matches.filter((p) => p.id !== parentId);
    return (picked ? [picked, ...rest] : rest).slice(0, 6);
  }, [parents, query, parentId]);

  if (added) {
    const parent = added.parent;
    return (
      <div className="flex flex-col gap-4">
        <Card>
          <EmptyState
            icon={<CircleCheck className="size-7" />}
            tone="green"
            title={t('addedTitle')}
            body={parent ? t(parent.joined ? 'addedJoined' : 'addedInvite', { name: parent.name || parent.phone }) : undefined}
          />
        </Card>
        {parent && !parent.joined ? (
          <InviteBox kind="parent" profileId={parent.id} name={parent.name} phone={parent.phone} invitedAt={parent.invitedAt} />
        ) : null}
        <ButtonLink href={`/admin/students/${added.id}`} size="lg" block icon={<Check aria-hidden className="size-5" />}>
          {t('addedDone')}
        </ButtonLink>
      </div>
    );
  }

  return (
    <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
      {isNew ? (
        <div className="form-progress">
          <div className="form-progress-bar" aria-hidden>
            <span style={{ inlineSize: `${(doneCount / steps.length) * 100}%` }} />
          </div>
          <span className="num text-sm text-muted" aria-label={t('formProgress', { done: doneCount, total: steps.length })}>
            <bdi>
              {doneCount} / {steps.length}
            </bdi>
          </span>
        </div>
      ) : null}

      <Step {...step(0)} title={t('gender')}>
        <div className="gender-pick" role="group" aria-labelledby={genderId}>
          <span id={genderId} className="sr-only">
            {t('gender')}
          </span>
          {GENDERS.map((g) => (
            <button key={g} type="button" aria-pressed={gender === g} onClick={() => edit(setGender)(g)}>
              <span className="gender-pick-badge">
                {/* Drawings: Vecteezy.com (licence in docs/credits.md). Decorative: the word below names the choice. */}
                {/* eslint-disable-next-line @next/next/no-img-element -- tiny local PNG, no resizing needed */}
                <img src={`/children/${g}.png`} alt="" width={207} height={480} />
              </span>
              <span className="gender-pick-word">{t(`genders.${g}`)}</span>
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
        <NameField label={t('name')} value={fullName} error={err('fullName')} onValue={edit(setFullName)} />
        {duplicateId && duplicateId !== student?.id ? (
          <Link href={`/admin/students/${duplicateId}`} className="add-row">
            <ExternalLink aria-hidden className="size-5" />
            {t('openExisting')}
          </Link>
        ) : null}
      </Step>

      <GradePicker
        label={t('colClass')}
        lead={<StepDot {...step(1)} />}
        value={grade}
        error={err('grade')}
        showMissing={!isNew}
        onChange={edit(setGrade)}
      />

      {isNew ? (
        <Step {...step(2)} title={t('parentSection')}>
          {hasParents ? (
            <div className="pick-tiles" role="group" aria-label={t('parentSection')}>
              <button type="button" aria-pressed={parentMode === 'existing'} onClick={() => setParentMode('existing')}>
                <Search aria-hidden className="size-6" />
                {t('parentExistingShort')}
              </button>
              <button type="button" aria-pressed={parentMode === 'new'} onClick={() => setParentMode('new')}>
                <UserPlus aria-hidden className="size-6" />
                {t('parentNewShort')}
              </button>
            </div>
          ) : null}
          {parentMode === 'existing' ? (
            <>
              <Field
                label={t('parentSearch')}
                type="search"
                autoComplete="off"
                value={query}
                error={err('parentPhone')}
                onChange={(e) => setQuery(e.target.value)}
              />
              <ul className="flex flex-col gap-1" aria-label={t('parentPick')}>
                {shownParents.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="pick-row surface-tap" aria-pressed={parentId === p.id} onClick={() => setParentId(p.id)}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- small local SVG avatar */}
                      <img src={avatarSrc(avatarKey('parent', p.id, null))} alt="" width={40} height={40} />
                      <span className="min-w-0 flex-1">
                        <span className="block break-words font-semibold">{p.fullName || p.phone}</span>
                        {p.phone ? <bdi className="num text-sm text-muted">{p.phone}</bdi> : null}
                      </span>
                      {parentId === p.id ? (
                        <span className="pick-check" aria-hidden>
                          <Check className="size-4" strokeWidth={3} />
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))}
                {shownParents.length === 0 ? <li className="py-3 text-center text-sm text-muted">{t('parentNone')}</li> : null}
              </ul>
            </>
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
        </Step>
      ) : null}

      <Step {...step(isNew ? 3 : 2)} title={t('home')}>
        <p className="text-muted">{t('homeParentSets')}</p>
        {noteOpen ? (
          <TextAreaField
            label={t('addressNote')}
            hint={t('addressNoteHint')}
            value={addressNote}
            maxLength={300}
            onChange={(e) => edit(setAddressNote)(e.target.value)}
          />
        ) : (
          <button type="button" className="add-row" onClick={() => setNoteOpen(true)}>
            <Plus aria-hidden className="size-5" />
            {t('addressNote')}
          </button>
        )}
      </Step>

      {general ? <Notice tone="error">{general}</Notice> : null}
      {isNew ? (
        <Button type="submit" size="lg" block loading={busy} icon={<Plus aria-hidden className="size-5" />}>
          {busy ? tc('saving') : t('addButton')}
        </Button>
      ) : (
        <SaveBar formId={formId} dirty={dirty} busy={busy} saved={saved} onUndo={undo} />
      )}
    </form>
  );
}

/** One numbered part of the form: a card with the step number, which turns into a green tick when the part is filled. */
function Step({ number, done, title, children }: { number: number; done: boolean; title: string; children: ReactNode }) {
  return (
    <section className="surface form-step p-4 md:p-5">
      <h2 className="form-step-head">
        <StepDot number={number} done={done} />
        {title}
      </h2>
      {children}
    </section>
  );
}

function StepDot({ number, done }: { number: number; done: boolean }) {
  return (
    <span className="form-step-dot" data-done={done ? '' : undefined} aria-hidden>
      {done ? <Check className="size-4" strokeWidth={3} /> : <span className="num">{number}</span>}
    </span>
  );
}
