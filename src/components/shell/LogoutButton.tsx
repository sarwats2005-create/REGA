'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Logout01 } from '@/components/icons/animated';
import { Button } from '@/components/ui/Button';
import { getBrowserSupabase } from '@/lib/supabase/client';

export function LogoutButton() {
  const t = useTranslations('common');
  const locale = useLocale();
  const [busy, setBusy] = useState(false);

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
    <Button
      variant="secondary"
      size="lg"
      block
      loading={busy}
      icon={<Logout01 aria-hidden size={20} className="flex-none rtl:-scale-x-100" />}
      onClick={logout}
    >
      {busy ? t('loggingOut') : t('logout')}
    </Button>
  );
}
