import { getTranslations } from 'next-intl/server';
import { Lock } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/States';
import { LanguageSwitcher } from './LanguageSwitcher';
import { LogoutButton } from './LogoutButton';

/** Logged in, but the account has no profile yet or was turned off by the school/owner. */
export async function AccountProblem({ kind }: { kind: 'no-profile' | 'turned-off' }) {
  const t = await getTranslations('account');
  const off = kind === 'turned-off';

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="pt-safe">
        <div className="mx-auto flex max-w-md justify-end px-4 py-3">
          <LanguageSwitcher />
        </div>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-4 pb-safe">
        <Card>
          <EmptyState
            icon={<Lock className="size-7" />}
            tone={off ? 'red' : 'orange'}
            title={off ? t('offTitle') : t('problemTitle')}
            body={off ? t('offBody') : t('problemBody')}
          />
        </Card>
        <LogoutButton />
      </main>
    </div>
  );
}
