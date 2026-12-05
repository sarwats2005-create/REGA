'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import type { ActionResult } from '@/lib/actions/result';
import { useErrorText } from '@/lib/actions/use-error-text';
import { Button, type ButtonVariant } from './Button';
import { Sheet } from './Sheet';

/**
 * A button that asks "Are you sure?" in a bottom sheet before doing something
 * (turn off, delete). `action` is a server action, already bound to its id.
 */
export function ConfirmButton({
  label,
  icon,
  variant = 'secondary',
  title,
  body,
  confirmLabel,
  confirmVariant = 'danger',
  action,
  redirectTo,
  block = false,
}: {
  label: string;
  icon?: ReactNode;
  variant?: ButtonVariant;
  title: string;
  body: string;
  confirmLabel: string;
  confirmVariant?: ButtonVariant;
  action: () => Promise<ActionResult<unknown>>;
  redirectTo?: string;
  block?: boolean;
}) {
  const tc = useTranslations('common');
  const errorText = useErrorText();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if (!result.ok) {
        setError(errorText(result));
        return;
      }
      setOpen(false);
      if (redirectTo) router.push(redirectTo);
      else router.refresh();
    } catch {
      setError(tc('errorBody'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant={variant} icon={icon} block={block} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title} closeLabel={tc('close')}>
        <p className="text-muted">{body}</p>
        {error ? (
          <p role="alert" className="mt-3 font-semibold text-bad">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex flex-col gap-2">
          <Button variant={confirmVariant} size="lg" block loading={busy} onClick={() => void confirm()}>
            {confirmLabel}
          </Button>
          <Button variant="ghost" block onClick={() => setOpen(false)}>
            {tc('cancel')}
          </Button>
        </div>
      </Sheet>
    </>
  );
}
