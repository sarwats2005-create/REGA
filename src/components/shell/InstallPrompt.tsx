'use client';

import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Check, ChevronRight, CircleCheck, Download, Share, Smartphone, SquarePlus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, IconTile } from '@/components/ui/Card';
import { Sheet } from '@/components/ui/Sheet';
import { canPromptInstall, isIos, isStandalone, promptInstall, subscribeInstall } from '@/lib/pwa/install-store';

/**
 * "Install the app". Android: the browser's own install dialog. iPhone: simple steps.
 * `row` (Account page, owner 2026-12-12): one settings row inside its own `<li>`, no explaining text, hidden where it cannot install.
 */
export function InstallPrompt({ row = false }: { row?: boolean }) {
  const t = useTranslations('install');
  const tc = useTranslations('common');
  const installed = useSyncExternalStore(subscribeInstall, isStandalone, () => false);
  const canPrompt = useSyncExternalStore(subscribeInstall, canPromptInstall, () => false);
  const ios = useSyncExternalStore(subscribeInstall, isIos, () => false);
  const [iosOpen, setIosOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function install() {
    setBusy(true);
    try {
      await promptInstall();
    } finally {
      setBusy(false);
    }
  }

  const iosSheet = ios ? (
    <Sheet open={iosOpen} onClose={() => setIosOpen(false)} title={t('iosTitle')} closeLabel={tc('close')}>
      <ol className="flex flex-col gap-3">
        <Step number={1} icon={<Share className="size-5" />} text={t('iosStep1')} />
        <Step number={2} icon={<SquarePlus className="size-5" />} text={t('iosStep2')} />
        <Step number={3} icon={<CircleCheck className="size-5" />} text={t('iosStep3')} />
      </ol>
      <p className="inset mt-4 text-sm">{t('iosNote')}</p>
    </Sheet>
  ) : null;

  if (row) {
    const tile = (
      <IconTile tone={installed ? 'green' : 'blue'} size="sm">
        {installed ? <CircleCheck className="size-[18px]" /> : <Download className="size-[18px]" />}
      </IconTile>
    );
    if (installed) {
      return (
        <li>
          <div className="settings-row">
            {tile}
            <span className="settings-row-label">{t('title')}</span>
            <Check aria-hidden className="size-5 flex-none text-ok" />
            <span className="sr-only">{t('installed')}</span>
          </div>
        </li>
      );
    }
    if (!canPrompt && !ios) return null;
    return (
      <li>
        <button
          type="button"
          className="settings-row"
          disabled={busy}
          aria-haspopup={ios ? 'dialog' : undefined}
          onClick={() => (ios ? setIosOpen(true) : void install())}
        >
          {tile}
          <span className="settings-row-label">{t('title')}</span>
          <ChevronRight aria-hidden className="size-5 flex-none text-dove rtl:rotate-180" />
        </button>
        {iosSheet}
      </li>
    );
  }

  if (installed) {
    return (
      <Card>
        <div className="flex items-center gap-3">
          <IconTile tone="green">
            <CircleCheck className="size-5" />
          </IconTile>
          <p className="font-semibold">{t('installed')}</p>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader icon={<Smartphone className="size-5" />} tone="blue" title={t('title')} hint={t('body')} />
      <div className="mt-4">
        {canPrompt ? (
          <Button block size="lg" loading={busy} icon={<Download aria-hidden className="size-5" />} onClick={install}>
            {t('button')}
          </Button>
        ) : ios ? (
          <Button block size="lg" icon={<Download aria-hidden className="size-5" />} onClick={() => setIosOpen(true)}>
            {t('button')}
          </Button>
        ) : (
          <p className="inset text-sm text-muted">{t('notSupported')}</p>
        )}
      </div>
      {iosSheet}
    </Card>
  );
}

function Step({ number, icon, text }: { number: number; icon: ReactNode; text: string }) {
  return (
    <li className="flex items-center gap-3">
      <span className="num grid size-8 flex-none place-items-center rounded-full bg-soft font-bold">{number}</span>
      <IconTile tone="blue" size="sm">
        {icon}
      </IconTile>
      <span className="flex-1">{text}</span>
    </li>
  );
}
