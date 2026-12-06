'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { useRouter } from '@/i18n/navigation';
import { changeMyPassword } from '@/lib/actions/password';
import type { ActionFail } from '@/lib/actions/result';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';

/** Owner and school admins: choose your own password (and replace a temporary one). */
export function PasswordCard({ temporary }: { temporary: boolean }) {
  const t = useTranslations('password');
  const errorText = useErrorText();
  const router = useRouter();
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
    <Card id="password">
      <CardHeader icon={<KeyRound className="size-5" />} tone="gold" title={t('title')} hint={t('hint')} />
      <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-4">
        {temporary && !saved ? <Notice tone="warn">{t('tempWarning')}</Notice> : null}
        {saved ? <Notice tone="success">{t('saved')}</Notice> : null}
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
    </Card>
  );
}
