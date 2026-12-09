'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy, Send } from 'lucide-react';
import { Button } from './Button';

/**
 * Shows something to pass on (a link or a password) with "Copy" and "Send".
 * "Send" opens the phone's share sheet (WhatsApp, Viber, SMS…); on a computer it opens WhatsApp.
 * `secret`: the message holds a password, so it is NEVER put in a link (on a computer "Send" copies it instead).
 */
export function ShareBox({
  shown,
  message,
  whatsappPhone,
  secret = false,
}: {
  shown: string;
  message: string;
  whatsappPhone?: string;
  secret?: boolean;
}) {
  const t = useTranslations('share');
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [pasteHint, setPasteHint] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setCopyFailed(false);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopyFailed(true);
    }
  }

  async function send() {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text: message });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    if (secret) {
      await copy();
      setPasteHint(true);
      return;
    }
    const to = whatsappPhone ? whatsappPhone.replace(/\D/g, '') : '';
    window.open(`https://wa.me/${to}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="inset num text-center font-mono text-base break-all select-all" dir="ltr">
        {shown}
      </p>
      {copyFailed ? <p className="text-sm text-muted">{t('copyFailed')}</p> : null}
      {pasteHint && !copyFailed ? <p className="text-sm text-muted">{t('copiedPaste')}</p> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="secondary"
          onClick={() => void copy()}
          icon={copied ? <Check aria-hidden className="size-5" /> : <Copy aria-hidden className="size-5" />}
        >
          {copied ? t('copied') : t('copy')}
        </Button>
        <Button variant="primary" onClick={() => void send()} icon={<Send aria-hidden className="size-5 rtl:-scale-x-100" />}>
          {t('send')}
        </Button>
      </div>
    </div>
  );
}
