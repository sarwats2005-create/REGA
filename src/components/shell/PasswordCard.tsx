'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronRight, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { IconTile } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { useRouter } from '@/i18n/navigation';
import { changeMyPassword } from '@/lib/actions/password';
import type { ActionFail } from '@/lib/actions/result';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';

/**
 * Owner and school admins: a "Password" row on Account (owner 2026-12-12: rows, no long text); the form opens in a
 * sheet. A temporary password opens the sheet straight away and marks the row orange.
 */
export function PasswordRow({ temporary }: { temporary: boolean }) {
  const t = useTranslations('password');
  const tc = useTranslations('common');
  const errorText = useErrorText();
  const router = useRouter();
  const [open, setOpen] = useState(temporary);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    setSaved(false);
    try {
      const result = await changeMyPassword({ password, confirm });
      if (!result.ok) {
        setProblem(result);
        return;
      }
      setPassword('');
      setConfirm('');
      setSaved(true);
      setOpen(false);
      // Someone who had to replace a temporary password goes on to their home screen.
      if (temporary) router.replace('/');
      else router.refresh();
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(false);
    }
  }

  const general = problem && !problem.field ? errorText(problem) : null;

  return (
    <>
      <button type="button" id="password" className="settings-row" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <IconTile tone="gold" size="sm">
          <KeyRound className="size-[18px]" />
        </IconTile>
        <span className="settings-row-label">{t('title')}</span>
        {temporary && !saved ? <span className="settings-row-value text-warn">{t('change')}</span> : null}
        {saved ? <span className="settings-row-value text-ok">{t('savedShort')}</span> : null}
        <ChevronRight aria-hidden className="size-5 flex-none text-dove rtl:rotate-180" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('title')} closeLabel={tc('close')}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          {temporary ? <Notice tone="warn">{t('tempWarning')}</Notice> : null}
          {general ? <Notice tone="error">{general}</Notice> : null}
          <Field
            label={t('new')}
            hint={t('rule')}
            type="password"
            autoComplete="new-password"
            ltr
            value={password}
            error={fieldError(problem, 'password', errorText)}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Field
            label={t('confirm')}
            type="password"
            autoComplete="new-password"
            ltr
            value={confirm}
            error={fieldError(problem, 'confirm', errorText)}
            onChange={(event) => setConfirm(event.target.value)}
          />
          <Button type="submit" size="lg" block loading={busy}>
            {busy ? t('saving') : t('save')}
          </Button>
        </form>
      </Sheet>
    </>
  );
}
