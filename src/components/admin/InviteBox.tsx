'use client';

import { useState, useSyncExternalStore } from 'react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Check, Copy, KeyRound, MessageCircle, Phone, Send } from 'lucide-react';
import { SectionCard } from '@/components/admin/SectionCard';
import { Button, buttonClass } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { markInvited } from '@/lib/actions/invite';
import { createParentLoginLink } from '@/lib/actions/login-link';
import { useErrorText } from '@/lib/actions/use-error-text';
import { loginUrl, looksLikePin, viberLink, whatsappLink } from '@/lib/invite';
import { formatPhone } from '@/lib/phone';

const noop = () => () => {};

/**
 * Invite a parent or driver (Phase E): opens WhatsApp or Viber with the message ready; the admin presses Send.
 * The message never holds a PIN or a password. Opening WhatsApp/Viber records "invite opened" (not "delivered").
 * Parents (plan 2026-12-09, Phase B): the admin first makes a one-time login link (7 days, one use); the message
 * carries that link, and the parent picks their own PIN on it. A new link stops the old one.
 */
export function InviteBox({
  kind,
  profileId,
  name,
  phone,
  invitedAt,
  status = [],
}: {
  kind: 'parent' | 'driver';
  profileId: string;
  name: string;
  /** E.164 */
  phone: string;
  invitedAt: string | null;
  /** Parents: "Joined …", "Link opened …", "Last login …" (written on the server). */
  status?: string[];
}) {
  const t = useTranslations('invite');
  const locale = useLocale();
  const format = useFormatter();
  const origin = useSyncExternalStore(
    noop,
    () => window.location.origin,
    () => '',
  );
  const [opened, setOpened] = useState(invitedAt);
  const [copied, setCopied] = useState<'message' | 'phone' | null>(null);
  const [viberHint, setViberHint] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const errorText = useErrorText();
  const [link, setLink] = useState<{ url: string; expiresText: string } | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  async function makeLink() {
    setLinkBusy(true);
    setLinkError(null);
    try {
      const result = await createParentLoginLink(profileId);
      if (result.ok) setLink(result.data);
      else setLinkError(errorText(result));
    } catch {
      setLinkError(errorText({ ok: false, error: 'generic' }));
    } finally {
      setLinkBusy(false);
    }
  }

  const url = kind === 'parent' ? link?.url : origin ? loginUrl(origin, locale, kind) : undefined;
  const message = url
    ? t(kind === 'driver' ? 'driverMessage' : 'parentMessage', {
        name: name || t('noName'),
        url,
        // Isolated left-to-right, so +964 750 … keeps its order inside Kurdish/Arabic text (also in WhatsApp).
        phone: `\u2066${formatPhone(phone)}\u2069`,
      })
    : '';
  // Last guard: an invite that looks like it carries a PIN is never sent.
  const safe = message !== '' && !looksLikePin(message);

  async function copy(what: 'message' | 'phone', text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setCopyFailed(false);
      window.setTimeout(() => setCopied(null), 2500);
      return true;
    } catch {
      setCopyFailed(true);
      return false;
    }
  }

  function record() {
    void markInvited(profileId)
      .then((result) => {
        if (result.ok && result.data) setOpened(result.data);
      })
      .catch(() => undefined);
  }

  async function openViber() {
    await copy('message', message);
    setViberHint(true);
    record();
    window.location.href = viberLink(phone);
  }

  const when = opened
    ? t('opened', {
        date: format.dateTime(new Date(opened), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Baghdad' }),
      })
    : t('notOpened');

  return (
    <SectionCard icon={<Send className="size-4 rtl:-scale-x-100" />} title={t('title')} hint={t('hint')}>
      <div className="flex flex-col gap-3">
        {kind === 'parent' ? (
          <div className="flex flex-col gap-2">
            <Button
              variant={link ? 'ghost' : 'primary'}
              block
              loading={linkBusy}
              onClick={() => void makeLink()}
              icon={<KeyRound aria-hidden className="size-5" />}
            >
              {linkBusy ? t('making') : link ? t('newLink') : t('makeLink')}
            </Button>
            <p className="text-sm text-muted">{link ? t('linkExpires', { date: link.expiresText }) : t('linkHint')}</p>
            {linkError ? (
              <p role="alert" className="text-sm font-semibold text-bad">
                {linkError}
              </p>
            ) : null}
          </div>
        ) : null}
        {kind === 'parent' && !link ? null : (
        <>
        <p className="inset text-sm whitespace-pre-line" dir="auto">
          {message || '…'}
        </p>
        <div className="grid grid-cols-2 gap-2">
          {safe ? (
            <a
              href={whatsappLink(phone, message)}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass('secondary', 'md')}
              onClick={record}
            >
              <MessageCircle aria-hidden className="size-5" />
              <span>{t('whatsapp')}</span>
            </a>
          ) : (
            <Button variant="secondary" disabled icon={<MessageCircle aria-hidden className="size-5" />}>
              {t('whatsapp')}
            </Button>
          )}
          <Button variant="secondary" disabled={!safe} onClick={() => void openViber()} icon={<Phone aria-hidden className="size-5" />}>
            {t('viber')}
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          <Button
            variant="ghost"
            disabled={!safe}
            onClick={() => void copy('message', message)}
            icon={copied === 'message' ? <Check aria-hidden className="size-5" /> : <Copy aria-hidden className="size-5" />}
          >
            {copied === 'message' ? t('copied') : t('copyMessage')}
          </Button>
          <Button
            variant="ghost"
            onClick={() => void copy('phone', phone)}
            icon={copied === 'phone' ? <Check aria-hidden className="size-5" /> : <Copy aria-hidden className="size-5" />}
          >
            {copied === 'phone' ? t('copied') : t('copyPhone')}
          </Button>
        </div>
        </>
        )}
        {viberHint ? <Notice tone="info">{t('viberHint')}</Notice> : null}
        {copyFailed ? <p className="text-sm text-muted">{t('copyFailed')}</p> : null}
        <p className="text-sm text-muted">{when}</p>
        {status.map((line) => (
          <p key={line} className="text-sm text-muted">
            {line}
          </p>
        ))}
      </div>
    </SectionCard>
  );
}
