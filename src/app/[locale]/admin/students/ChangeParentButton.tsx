'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowLeftRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Field, SelectField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { useRouter } from '@/i18n/navigation';
import type { ActionFail } from '@/lib/actions/result';
import { changeStudentParent } from '@/lib/actions/students';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';
import type { ParentOption } from './StudentForm';

/**
 * "Change parent" (owner 2026-12-12): a student has ONE parent; moving it to another parent of
 * this school needs the admin's own password, checked on the server.
 */
export function ChangeParentButton({
  studentId,
  currentParentId,
  parents,
}: {
  studentId: string;
  currentParentId: string | null;
  parents: ParentOption[];
}) {
  const t = useTranslations('students');
  const tc = useTranslations('common');
  const errorText = useErrorText();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [parentId, setParentId] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const choices = parents.filter((p) => p.id !== currentParentId);

  function close() {
    setOpen(false);
    setPassword('');
    setProblem(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!parentId) {
      setProblem({ ok: false, error: 'parentRequired', field: 'parent' });
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const result = await changeStudentParent({ studentId, parentId, password });
      if (!result.ok) {
        setProblem(result);
        return;
      }
      close();
      setParentId('');
      router.refresh();
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(false);
    }
  }

  const err = (field: string) => fieldError(problem, field, errorText);
  const general = problem && !problem.field ? errorText(problem) : null;

  return (
    <>
      <Button variant="secondary" block icon={<ArrowLeftRight aria-hidden className="size-5" />} onClick={() => setOpen(true)}>
        {currentParentId ? t('changeParent') : t('setParent')}
      </Button>
      <Sheet open={open} onClose={close} title={currentParentId ? t('changeParent') : t('setParent')} closeLabel={tc('close')}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <p className="text-muted">{t('changeParentBody')}</p>
          {choices.length === 0 ? <p className="font-semibold text-warn">{t('changeParentNone')}</p> : null}
          <SelectField
            label={t('parentPick')}
            value={parentId}
            error={err('parent') ?? err('children')}
            onChange={(e) => setParentId(e.target.value)}
            options={[
              { value: '', label: t('parentPickPlaceholder') },
              ...choices.map((p) => ({ value: p.id, label: p.phone ? `${p.fullName || p.phone} · ⁦${p.phone}⁩` : p.fullName })),
            ]}
          />
          <Field
            label={t('yourPassword')}
            hint={t('yourPasswordHint')}
            type="password"
            ltr
            autoComplete="current-password"
            value={password}
            error={err('password')}
            onChange={(e) => setPassword(e.target.value)}
          />
          {general ? (
            <p role="alert" className="font-semibold text-bad">
              {general}
            </p>
          ) : null}
          <div className="flex flex-col gap-2">
            <Button type="submit" size="lg" block loading={busy} disabled={choices.length === 0}>
              {t('changeParentSave')}
            </Button>
            <Button variant="ghost" block onClick={close}>
              {tc('cancel')}
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}
