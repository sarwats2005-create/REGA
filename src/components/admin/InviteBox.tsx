'use client';

import { useState, useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Check, CheckCheck, Copy, Send } from 'lucide-react';
import { SectionCard } from '@/components/admin/SectionCard';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { Pill } from '@/components/ui/Pill';
import { markInvited } from '@/lib/actions/invite';
import { createParentLoginLink } from '@/lib/actions/login-link';
import { useErrorText } from '@/lib/actions/use-error-text';
import { loginUrl, looksLikePin, viberLink, whatsappLink } from '@/lib/invite';
import { formatPhone } from '@/lib/phone';

const noop = () => () => {};

/** WhatsApp and Viber marks, white on the apps' own colours (owner 2026-12-12: "feels familiar"). */
function WhatsAppMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-6" fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2l-.7-.3z" />
    </svg>
  );
}
function ViberMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2.5c5.2 0 8.5 2.4 8.5 8.3 0 5.8-3.3 8.1-8.5 8.1-.9 0-1.8-.1-2.6-.2L6 21v-3.4c-1.9-1.3-2.5-3.6-2.5-6.8 0-5.9 3.3-8.3 8.5-8.3z" />
      <path
        d="M9.2 7.8c.4-.3.9-.3 1.1.1l.7 1.3c.2.4.1.8-.2 1l-.4.3c.4 1 1.2 1.8 2.2 2.2l.3-.4c.2-.3.6-.4 1-.2l1.3.7c.4.2.4.7.1 1.1-.6.7-1.4 1-2.3.6a7.4 7.4 0 0 1-4.3-4.3c-.4-.9-.1-1.7.5-2.4z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}

/**
 * Invite a parent or driver (Phase E; owner 2026-12-12: buttons only, nothing to read). One tap on WhatsApp or
 * Viber makes the parent's one-time login link (7 days, one use; a new link stops the old one) and opens the app
 * with the message ready. The message never holds a PIN or a password. Opening the app records "invite opened".
 */
export function InviteBox({
  kind,
  profileId,
  name,
  phone,
  invitedAt,
  joined = false,
}: {
  kind: 'parent' | 'driver';
  profileId: string;
  name: string;
  /** E.164 */
  phone: string;
  invitedAt: string | null;
  /** Parent picked a PIN on their link. */
  joined?: boolean;
}) {
  const t = useTranslations('invite');
  const locale = useLocale();
  const origin = useSyncExternalStore(
    noop,
    () => window.location.origin,
    () => '',
  );
  const [opened, setOpened] = useState(invitedAt);
  const [copied, setCopied] = useState<'message' | 'phone' | null>(null);
  const [viberHint, setViberHint] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const errorText = useErrorText();

  /** The ready message; for a parent this makes the login link first (once per visit). Null = do not send. */
  async function ensureMessage(): Promise<string | null> {
    let url = kind === 'parent' ? linkUrl : origin ? loginUrl(origin, locale, kind) : null;
    if (kind === 'parent' && !url) {
      const result = await createParentLoginLink(profileId);
      if (!result.ok) {
        setProblem(errorText(result));
        return null;
      }
      url = result.data.url;
      setLinkUrl(url);
    }
    if (!url) return null;
    const message = t(kind === 'driver' ? 'driverMessage' : 'parentMessage', {
      name: name || t('noName'),
      url,
      // Isolated left-to-right, so +964 750 … keeps its order inside Kurdish/Arabic text (also in WhatsApp).
      phone: `⁦${formatPhone(phone)}⁩`,
    });
    // Last guard: an invite that looks like it carries a PIN is never sent.
    return looksLikePin(message) ? null : message;
  }

  function record() {
    void markInvited(profileId)
      .then((result) => {
        if (result.ok && result.data) setOpened(result.data);
      })
      .catch(() => undefined);
  }

  async function run(job: () => Promise<void>) {
    setBusy(true);
    setProblem(null);
    try {
      await job();
    } catch {
      setProblem(errorText({ ok: false, error: 'generic' }));
    } finally {
      setBusy(false);
    }
  }

  async function copyText(what: 'message' | 'phone', text: string | Promise<string | null>): Promise<boolean> {
    try {
      if (typeof text === 'string') await navigator.clipboard.writeText(text);
      else {
        // A promised text keeps the tap's permission to copy on phones (Safari) while the link is made.
        const blob = text.then((v) => {
          if (!v) throw new Error('nothing to copy');
          return new Blob([v], { type: 'text/plain' });
        });
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      }
      setCopied(what);
      window.setTimeout(() => setCopied(null), 2500);
      return true;
    } catch {
      return false;
    }
  }

  function sendWhatsApp() {
    // Opened inside the tap so phones do not block it; pointed at WhatsApp once the message is ready.
    const tab = window.open('', '_blank');
    void run(async () => {
      const message = await ensureMessage();
      if (!message) {
        tab?.close();
        return;
      }
      record();
      const href = whatsappLink(phone, message);
      if (tab) tab.location.href = href;
      else window.location.href = href;
    });
  }

  function sendViber() {
    void run(async () => {
      // Viber cannot take a ready text: the message goes to the clipboard and the admin pastes it.
      const ready = ensureMessage();
      const ok = await copyText('message', ready);
      if (!(await ready)) return;
      setViberHint(ok);
      record();
      window.location.href = viberLink(phone);
    });
  }

  function copyMessage() {
    void run(async () => {
      await copyText('message', ensureMessage());
    });
  }

  const badge = joined ? (
    <Pill tone="green" icon={<CheckCheck aria-hidden className="size-4" />}>
      {t('badgeJoined')}
    </Pill>
  ) : opened ? (
    <Pill icon={<Check aria-hidden className="size-4" />}>{t('badgeSent')}</Pill>
  ) : null;

  return (
    <SectionCard icon={<Send className="size-4 rtl:-scale-x-100" />} title={t('title')} action={badge}>
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-app btn-whatsapp" disabled={busy} onClick={sendWhatsApp}>
            <WhatsAppMark />
            <span>{t('whatsapp')}</span>
          </button>
          <button type="button" className="btn-app btn-viber" disabled={busy} onClick={sendViber}>
            <ViberMark />
            <span>{t('viber')}</span>
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="ghost"
            disabled={busy}
            onClick={copyMessage}
            icon={copied === 'message' ? <Check aria-hidden className="size-5" /> : <Copy aria-hidden className="size-5" />}
          >
            {copied === 'message' ? t('copied') : t('copyMessage')}
          </Button>
          <Button
            variant="ghost"
            onClick={() => void copyText('phone', phone)}
            icon={copied === 'phone' ? <Check aria-hidden className="size-5" /> : <Copy aria-hidden className="size-5" />}
          >
            {copied === 'phone' ? t('copied') : t('copyPhone')}
          </Button>
        </div>
        {viberHint ? <Notice tone="info">{t('viberHint')}</Notice> : null}
        {problem ? (
          <p role="alert" className="text-sm font-semibold text-bad">
            {problem}
          </p>
        ) : null}
      </div>
    </SectionCard>
  );
}
