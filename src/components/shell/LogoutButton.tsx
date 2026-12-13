'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Logout01 } from '@/components/icons/animated';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { getBrowserSupabase } from '@/lib/supabase/client';

/** Log out. `askFirst` (parents): "Are you sure? You need your PIN to come back." */
export function LogoutButton({ askFirst = false }: { askFirst?: boolean }) {
  const t = useTranslations('common');
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await getBrowserSupabase().auth.signOut();
    } finally {
      // Full reload so no screen keeps old data in memory.
      window.location.replace(`/${locale}/login`);
    }
  }

  const icon = <Logout01 aria-hidden size={20} className="flex-none rtl:-scale-x-100" />;

  return (
    <>
      <Button
        variant="secondary"
        size="lg"
        block
        className="btn-logout"
        loading={busy && !askFirst}
        icon={icon}
        onClick={() => (askFirst ? setOpen(true) : void logout())}
      >
        {busy && !askFirst ? t('loggingOut') : t('logout')}
      </Button>
      {askFirst ? (
        <Sheet open={open} onClose={() => setOpen(false)} title={t('logoutTitle')} closeLabel={t('close')}>
          <p className="text-muted">{t('logoutBody')}</p>
          <div className="mt-5 flex flex-col gap-2">
            <Button variant="danger" size="lg" block loading={busy} icon={icon} onClick={() => void logout()}>
              {busy ? t('loggingOut') : t('logout')}
            </Button>
            <Button variant="ghost" block onClick={() => setOpen(false)}>
              {t('cancel')}
            </Button>
          </div>
        </Sheet>
      ) : null}
    </>
  );
}
