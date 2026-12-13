'use client';

import { useState, type ChangeEvent, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Download, FileUp } from 'lucide-react';
import { ArrowRight01, CheckmarkCircle02 } from '@/components/icons/animated';
import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { Notice } from '@/components/ui/Notice';
import { Link, useRouter } from '@/i18n/navigation';
import { checkImport, runImportChunk, startImport } from '@/lib/actions/import';
import type { ActionFail } from '@/lib/actions/result';
import { useErrorText } from '@/lib/actions/use-error-text';
import { CSV_COLUMNS, CSV_MAX_BYTES, CSV_REQUIRED, decodeCsv } from '@/lib/import/csv';
import { problemCsv } from '@/lib/import/report';
import type { ImportCheck, ImportResult, ImportRowView } from '@/lib/import/types';
import { formatPhone } from '@/lib/phone';

type Plan = Extract<ImportCheck, { kind: 'plan' }>;
type Step =
  | { name: 'start' }
  | { name: 'reading' }
  | { name: 'check'; text: string; plan: Plan }
  | { name: 'adding'; batchId: string; handled: number; toAdd: number; stopped: boolean };

const PAGE = '/admin/students/import';
const PROBLEMS = [
  'phoneInvalid',
  'phoneTaken',
  'nameMissing',
  'nameInvalid',
  'genderMissing',
  'parentNameMissing',
  'homeInvalid',
  'routeUnknown',
  'tooLong',
  'review',
  'duplicate',
  'parent_mismatch',
  'name_missing',
  'name_invalid',
  'gender_missing',
  'gradeInvalid',
  'grade_invalid',
  'student_duplicate',
  'save_failed',
  'generic',
] as const;
type Problem = (typeof PROBLEMS)[number];

export function ImportFlow({
  result,
  resume,
  already,
}: {
  result: ImportResult | null;
  resume: { batchId: string; handled: number; toAdd: number } | null;
  already: boolean;
}) {
  const t = useTranslations('import');
  const errorText = useErrorText();
  const router = useRouter();
  const [step, setStep] = useState<Step>(() =>
    result && !result.finished
      ? { name: 'adding', batchId: result.batchId, handled: result.handled, toAdd: result.toAdd, stopped: true }
      : { name: 'start' },
  );
  const [error, setError] = useState<ActionFail | null>(null);
  const [busy, setBusy] = useState(false);

  const problemText = (key: string) => t(`problem.${(PROBLEMS as readonly string[]).includes(key) ? (key as Problem) : 'generic'}`);

  function download(rows: ImportRowView[]) {
    const csv = problemCsv(
      rows.map((r) => ({
        rowNo: r.rowNo,
        problem: problemText(r.problem),
        parent_phone: r.parentPhone,
        parent_name: r.parentName,
        student_name: r.fullName,
        gender: r.gender,
        grade: r.grade,
        home_lat: r.lat === null ? '' : String(r.lat),
        home_lng: r.lng === null ? '' : String(r.lng),
        address_note: r.addressNote,
      })),
    );
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rega-problem-rows.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(null);
    if (file.size > CSV_MAX_BYTES) {
      setError({ ok: false, error: 'csvTooBig' });
      return;
    }
    setStep({ name: 'reading' });
    const decoded = decodeCsv(new Uint8Array(await file.arrayBuffer()));
    if (!decoded.ok) {
      setError({ ok: false, error: decoded.error });
      setStep({ name: 'start' });
      return;
    }
    const checked = await checkImport(decoded.text).catch(() => null);
    if (!checked || !checked.ok) {
      setError(checked && !checked.ok ? checked : { ok: false, error: 'generic' });
      setStep({ name: 'start' });
      return;
    }
    if (checked.data.kind === 'already') {
      router.replace(`${PAGE}?batch=${checked.data.batchId}&already=1`);
      return;
    }
    setStep({ name: 'check', text: decoded.text, plan: checked.data });
  }

  async function runAll(batchId: string, handled: number, toAdd: number) {
    setStep({ name: 'adding', batchId, handled, toAdd, stopped: false });
    for (;;) {
      const next = await runImportChunk(batchId).catch(() => null);
      if (!next || !next.ok) {
        setError(next && !next.ok ? next : { ok: false, error: 'generic' });
        setStep({ name: 'adding', batchId, handled, toAdd, stopped: true });
        return;
      }
      handled = next.data.handled;
      setStep({ name: 'adding', batchId, handled, toAdd: next.data.toAdd, stopped: false });
      if (next.data.finished) {
        router.replace(`${PAGE}?batch=${batchId}`);
        return;
      }
    }
  }

  async function add(text: string) {
    setBusy(true);
    setError(null);
    const started = await startImport(text).catch(() => null);
    setBusy(false);
    if (!started || !started.ok) {
      setError(started && !started.ok ? started : { ok: false, error: 'generic' });
      return;
    }
    await runAll(started.data.batchId, 0, step.name === 'check' ? step.plan.totals.students : 0);
  }

  const errorBox = error ? <Notice tone="error">{errorText(error)}</Notice> : null;

  // ── 4 · result ──────────────────────────────────────────────────
  if (result?.finished && step.name === 'start') {
    return (
      <div className="flex flex-col gap-3">
        {already ? <Notice tone="info">{t('alreadyBody')}</Notice> : null}
        <Card className="flex flex-col items-center gap-1 text-center">
          <span className="icon-tile lg mb-1" data-tone="green" aria-hidden>
            <CheckmarkCircle02 size={30} animateOnView />
          </span>
          <p className="text-lg font-semibold">{t('added', { count: result.added })}</p>
          <p className="text-muted">{t('parentsLine', { new: result.parentsNew, reused: result.parentsReused })}</p>
          {result.skipped > 0 ? <p className="text-sm text-muted">{t('skippedLine', { count: result.skipped })}</p> : null}
        </Card>
        {result.notAdded.length + result.noHome + result.noRoute > 0 ? (
          <ul className="list-card">
            {result.notAdded.length > 0 ? (
              <li>
                <button type="button" className="list-row w-full text-start" onClick={() => download(result.notAdded)}>
                  <span className="pill" data-tone="orange">
                    <span className="num">{result.notAdded.length}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{t('notAdded', { count: result.notAdded.length })}</span>
                    <span className="block text-sm text-muted">{t('notAddedHint')}</span>
                  </span>
                  <Download aria-hidden className="size-5 flex-none text-muted" />
                </button>
              </li>
            ) : null}
            {result.noHome > 0 ? (
              <ResultLink
                href="/admin/students"
                count={result.noHome}
                tone="orange"
                title={t('noHome', { count: result.noHome })}
                hint={t('noHomeHint')}
              />
            ) : null}
            {result.noRoute > 0 ? (
              <ResultLink
                href="/admin/routes"
                count={result.noRoute}
                tone="gray"
                title={t('noRoute', { count: result.noRoute })}
                hint={t('noRouteHint')}
              />
            ) : null}
          </ul>
        ) : null}
        {result.notAdded.length > 0 ? (
          <Card className="py-2 md:py-3">
            <ul>
              {result.notAdded.slice(0, 100).map((r) => (
                <li key={r.rowNo} className="import-problem">
                  <ProblemRow row={r} text={problemText(r.problem)} rowLabel={t('row', { no: r.rowNo })} />
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        <ButtonLink href="/admin/students" size="lg" block>
          {t('openStudents')}
        </ButtonLink>
        <Link href={PAGE} replace className="add-row justify-center">
          {t('importAnother')}
        </Link>
      </div>
    );
  }

  // ── 3 · adding ──────────────────────────────────────────────────
  if (step.name === 'adding') {
    const percent = step.toAdd > 0 ? Math.round((step.handled / step.toAdd) * 100) : 0;
    return (
      <div className="flex flex-col gap-3">
        <Card className="flex flex-col gap-3 text-center" aria-live="polite">
          <p className="font-semibold">{t('adding')}</p>
          <p className="disp num import-count">
            {step.handled}
            <span className="text-muted">/{step.toAdd}</span>
          </p>
          <p className="text-sm text-muted">{t('addingBody')}</p>
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={t('adding')}>
            <span style={{ inlineSize: `${percent}%` }} />
          </div>
          <p className="text-sm text-muted">{t('canLeave')}</p>
        </Card>
        {errorBox}
        {step.stopped ? (
          <Button size="lg" block loading={busy} onClick={() => void runAll(step.batchId, step.handled, step.toAdd)}>
            {t('continue')}
          </Button>
        ) : null}
      </div>
    );
  }

  // ── 2 · check before adding ─────────────────────────────────────
  if (step.name === 'check') {
    return (
      <CheckStep
        plan={step.plan}
        busy={busy}
        errorBox={errorBox}
        onAdd={() => void add(step.text)}
        onDownload={download}
        onAgain={() => setStep({ name: 'start' })}
        problemText={problemText}
      />
    );
  }

  // ── 1 · start ───────────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-3 md:grid md:grid-cols-2 md:items-start">
      <div className="flex flex-col gap-3">
        {resume ? (
          <Notice
            tone="warn"
            action={
              <Button variant="secondary" size="sm" onClick={() => void runAll(resume.batchId, resume.handled, resume.toAdd)}>
                {t('continue')}
              </Button>
            }
          >
            <p className="font-medium">{t('resumeTitle')}</p>
            <p>{t('resumeBody', { handled: resume.handled, total: resume.toAdd })}</p>
          </Notice>
        ) : null}
        <Card>
          <ol>
            <li className="import-step">
              <span className="step-no num">1</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{t('step1Title')}</p>
                <p className="text-sm text-muted">{t('step1Body')}</p>
                <a href="/rega-import-template.csv" download className="btn btn-secondary btn-md mt-2">
                  <Download aria-hidden className="size-5" />
                  <span>{t('downloadTemplate')}</span>
                </a>
              </div>
            </li>
            <li className="import-step">
              <span className="step-no num">2</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{t('step2Title')}</p>
                <p className="text-sm text-muted">{t('step2Body')}</p>
              </div>
            </li>
            <li className="import-step">
              <span className="step-no num">3</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{t('step3Title')}</p>
              </div>
            </li>
          </ol>
        </Card>
      </div>
      <div className="flex flex-col gap-3">
        {errorBox}
        <label className="import-drop" aria-busy={step.name === 'reading' || undefined}>
          <span className="icon-tile" aria-hidden>
            <FileUp className="size-5" />
          </span>
          <span className="font-medium">{step.name === 'reading' ? t('reading') : t('chooseFile')}</span>
          <span className="text-sm text-muted">{t('fileHint')}</span>
          <input type="file" accept=".csv,text/csv" className="sr-only" disabled={step.name === 'reading'} onChange={(e) => void onFile(e)} />
        </label>
        <Card>
          <p className="mb-2 font-semibold">{t('columnsTitle')}</p>
          <p className="import-cols">{CSV_COLUMNS.map((c) => (CSV_REQUIRED.includes(c) ? `${c}*` : c)).join(' · ')}</p>
          <p className="mt-2 text-sm text-muted">{t('columnsNote')}</p>
        </Card>
      </div>
    </div>
  );
}

function CheckStep({
  plan,
  busy,
  errorBox,
  onAdd,
  onDownload,
  onAgain,
  problemText,
}: {
  plan: Plan;
  busy: boolean;
  errorBox: ReactNode;
  onAdd: () => void;
  onDownload: (rows: ImportRowView[]) => void;
  onAgain: () => void;
  problemText: (key: string) => string;
}) {
  const t = useTranslations('import');
  const groups = {
    problems: plan.problems.filter((r) => r.problem !== 'review'),
    check: plan.problems.filter((r) => r.problem === 'review'),
    skipped: plan.duplicates,
  };
  const keys = (Object.keys(groups) as (keyof typeof groups)[]).filter((k) => groups[k].length > 0);
  const [filter, setFilter] = useState<keyof typeof groups>(keys[0] ?? 'problems');
  const shown = groups[filter];
  const { totals } = plan;

  return (
    <div className="flex flex-col gap-3 md:grid md:grid-cols-2 md:items-start">
      <div className="flex flex-col gap-3">
        <section className="bg-hero flex flex-col gap-3 p-5" aria-live="polite">
          <div className="flex items-end gap-3">
            <span className="disp num import-count">{totals.students}</span>
            <span className="pb-1 text-lg font-medium">{t('willAdd', { count: totals.students })}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="hero-tag">{t('parentsNew', { count: totals.parentsNew })}</span>
            {totals.parentsReused > 0 ? <span className="hero-tag">{t('parentsReused', { count: totals.parentsReused })}</span> : null}
            {totals.multiChildParents > 0 ? (
              <span className="hero-tag" data-tone="lime">
                {t('families', { count: totals.multiChildParents })}
              </span>
            ) : null}
          </div>
        </section>
        {totals.noHome > 0 ? <Notice tone="info">{t('noHomeNote', { count: totals.noHome })}</Notice> : null}
      </div>
      <div className="flex flex-col gap-3">
        {keys.length === 0 ? (
          <Notice tone="success">{t('noProblems')}</Notice>
        ) : (
          <>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0" role="group" aria-label={t('filterLabel')}>
              {keys.map((k) => (
                <button key={k} type="button" className="chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>
                  {t(`chip.${k}`)} <b className="num">{groups[k].length}</b>
                </button>
              ))}
            </div>
            <Card className="py-2 md:py-3">
              <ul>
                {shown.slice(0, 100).map((r) => (
                  <li key={r.rowNo} className="import-problem">
                    <ProblemRow row={r} text={problemText(r.problem)} rowLabel={t('row', { no: r.rowNo })} />
                  </li>
                ))}
              </ul>
              {shown.length > 100 ? <p className="pt-2 text-sm text-muted">{t('more', { count: shown.length - 100 })}</p> : null}
            </Card>
            {plan.problems.length > 0 ? (
              <Button variant="secondary" block icon={<Download aria-hidden className="size-5" />} onClick={() => onDownload(plan.problems)}>
                {t('downloadProblems')}
              </Button>
            ) : null}
          </>
        )}
        {errorBox}
        {totals.students > 0 ? (
          <Button size="lg" block loading={busy} onClick={onAdd}>
            {t('addButton', { count: totals.students })}
          </Button>
        ) : (
          <Notice tone="warn">{t('nothingToAdd')}</Notice>
        )}
        {plan.problems.length > 0 ? <p className="text-sm text-muted">{t('leftOutNote')}</p> : null}
        <button type="button" className="add-row justify-center" onClick={onAgain}>
          {t('chooseOther')}
        </button>
      </div>
    </div>
  );
}

function ProblemRow({ row, text, rowLabel }: { row: ImportRowView; text: string; rowLabel: string }) {
  const who = [row.parentPhone ? formatPhone(row.parentPhone) : '', row.parentName, row.fullName].filter(Boolean).join(' · ');
  return (
    <>
      <span className="row-no num">{rowLabel}</span>
      <div className="min-w-0 flex-1">
        <p className="font-medium">{text}</p>
        {who ? (
          <p className="truncate text-sm text-muted">
            <bdi>{who}</bdi>
          </p>
        ) : null}
      </div>
    </>
  );
}

function ResultLink({ href, count, tone, title, hint }: { href: string; count: number; tone: 'orange' | 'gray'; title: string; hint: string }) {
  return (
    <li>
      <Link href={href} className="list-row">
        <span className="pill" data-tone={tone}>
          <span className="num">{count}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{title}</span>
          <span className="block text-sm text-muted">{hint}</span>
        </span>
        <ArrowRight01 aria-hidden size={20} className="flex-none text-dove rtl:rotate-180" />
      </Link>
    </li>
  );
}
