'use client';

import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { CircleCheck, Download, Share, Smartphone, SquarePlus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, IconTile } from '@/components/ui/Card';
import { Sheet } from '@/components/ui/Sheet';
import { canPromptInstall, isIos, isStandalone, promptInstall, subscribeInstall } from '@/lib/pwa/install-store';

/** "Install the app" card. Android: the browser's own install dialog. iPhone: simple steps. */
export function InstallPrompt() {
  const t = useTranslations('install');
  const tc = useTranslations('common');
  const installed = useSyncExternalStore(subscribeInstall, isStandalone, () => false);
  const canPrompt = useSyncExternalStore(subscribeInstall, canPromptInstall, () => false);
  const ios = useSyncExternalStore(subscribeInstall, isIos, () => false);
  const [iosOpen, setIosOpen] = useState(false);
  const [busy, setBusy] = useState(false);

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

  async function install() {
    setBusy(true);
    try {
      await promptInstall();
    } finally {
      setBusy(false);
    }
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

      {ios ? (
        <Sheet open={iosOpen} onClose={() => setIosOpen(false)} title={t('iosTitle')} closeLabel={tc('close')}>
          <ol className="flex flex-col gap-3">
            <Step number={1} icon={<Share className="size-5" />} text={t('iosStep1')} />
            <Step number={2} icon={<SquarePlus className="size-5" />} text={t('iosStep2')} />
            <Step number={3} icon={<CircleCheck className="size-5" />} text={t('iosStep3')} />
          </ol>
          <p className="inset mt-4 text-sm">{t('iosNote')}</p>
        </Sheet>
      ) : null}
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
