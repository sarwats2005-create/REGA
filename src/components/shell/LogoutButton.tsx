'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Logout01 } from '@/components/icons/animated';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { getBrowserSupabase } from '@/lib/supabase/client';

/** Log out. With `askFirst` (parents), it first asks "Are you sure? You need your PIN to come back." */
export function LogoutButton({ askFirst = false }: { askFirst?: boolean }) {
  const t = useTranslations('common');
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await getBrowserSupabase().auth.signOut();
    } finally {
      // Full reload so no screen keeps old data in memory.
      window.location.replace(`/${locale}/login`);
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        size="lg"
        block
        loading={busy && !asking}
        icon={<Logout01 aria-hidden size={20} className="flex-none rtl:-scale-x-100" />}
        onClick={() => (askFirst ? setAsking(true) : void logout())}
      >
        {busy ? t('loggingOut') : t('logout')}
      </Button>
      {askFirst ? (
        <Sheet open={asking} onClose={() => setAsking(false)} title={t('logoutAskTitle')} closeLabel={t('close')}>
          <p className="text-muted">{t('logoutAskParent')}</p>
          <div className="mt-5 flex flex-col gap-2">
            <Button variant="danger" size="lg" block loading={busy} onClick={() => void logout()}>
              {busy ? t('loggingOut') : t('logout')}
            </Button>
            <Button variant="ghost" block onClick={() => setAsking(false)}>
              {t('cancel')}
            </Button>
          </div>
        </Sheet>
      ) : null}
    </>
  );
}
