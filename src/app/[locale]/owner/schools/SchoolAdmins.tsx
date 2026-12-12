'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { KeyRound, Power, UserPlus, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { Field } from '@/components/ui/Field';
import { NameField } from '@/components/ui/NameField';
import { Notice } from '@/components/ui/Notice';
import { Pill } from '@/components/ui/Pill';
import { Sheet } from '@/components/ui/Sheet';
import { useRouter } from '@/i18n/navigation';
import { addSchoolAdmin, resetAdminPassword, setAdminActive, type NewAdmin } from '@/lib/actions/owner';
import type { ActionFail } from '@/lib/actions/result';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';
import { AdminCredentials } from './AdminCredentials';

export interface AdminRow {
  id: string;
  fullName: string;
  email: string;
  active: boolean;
}

/** The school's admins: add one, give a new temporary password, turn off or on. */
export function SchoolAdmins({ schoolId, admins }: { schoolId: string; admins: AdminRow[] }) {
  const t = useTranslations('owner');
  const tc = useTranslations('common');
  const errorText = useErrorText();
  const router = useRouter();

  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const [credentials, setCredentials] = useState<NewAdmin | null>(null);
  const [resetBusy, setResetBusy] = useState<string | null>(null);

  function closeSheet() {
    setAddOpen(false);
    setCredentials(null);
    setProblem(null);
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      const result = await addSchoolAdmin({ schoolId, fullName: name, email });
      if (!result.ok) {
        setProblem(result);
        return;
      }
      setName('');
      setEmail('');
      setCredentials(result.data);
      router.refresh();
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(false);
    }
  }

  async function reset(admin: AdminRow) {
    setResetBusy(admin.id);
    try {
      const result = await resetAdminPassword(admin.id);
      if (result.ok) {
        setCredentials({ email: admin.email, tempPassword: result.data.tempPassword });
        setAddOpen(true);
      } else {
        setProblem(result);
      }
    } finally {
      setResetBusy(null);
    }
  }

  const general = problem && !problem.field && !addOpen ? errorText(problem) : null;

  return (
    <Card>
      <CardHeader
        icon={<UsersRound className="size-5" />}
        tone="purple"
        title={t('admins')}
        hint={t('adminsHint')}
      />
      <div className="mt-4 flex flex-col gap-3">
        {general ? <Notice tone="error">{general}</Notice> : null}
        {admins.length === 0 ? <p className="text-muted">{t('noAdmins')}</p> : null}
        {admins.map((admin) => (
          <div key={admin.id} className="inset flex flex-col gap-3">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{admin.fullName || admin.email}</p>
                <p className="truncate text-sm text-muted">
                  <bdi className="num">{admin.email}</bdi>
                </p>
              </div>
              <Pill tone={admin.active ? 'green' : 'gray'}>{admin.active ? tc('on') : tc('off')}</Pill>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                loading={resetBusy === admin.id}
                onClick={() => void reset(admin)}
                icon={<KeyRound aria-hidden className="size-5" />}
              >
                {t('newPassword')}
              </Button>
              <ConfirmButton
                label={admin.active ? tc('turnOff') : tc('turnOn')}
                variant="ghost"
                icon={<Power aria-hidden className="size-5" />}
                title={admin.active ? t('adminOffTitle') : t('adminOnTitle')}
                body={admin.active ? t('adminOffBody') : t('adminOnBody')}
                confirmLabel={admin.active ? tc('turnOff') : tc('turnOn')}
                confirmVariant={admin.active ? 'danger' : 'ok'}
                action={() => setAdminActive(admin.id, !admin.active)}
              />
            </div>
          </div>
        ))}
        <Button variant="secondary" block onClick={() => setAddOpen(true)} icon={<UserPlus aria-hidden className="size-5" />}>
          {t('addAdmin')}
        </Button>
      </div>

      <Sheet open={addOpen} onClose={closeSheet} title={credentials ? t('credentialsTitle') : t('addAdmin')} closeLabel={tc('close')}>
        {credentials ? (
          <div className="flex flex-col gap-4">
            <AdminCredentials email={credentials.email} password={credentials.tempPassword} />
            <Button variant="ghost" block onClick={closeSheet}>
              {tc('done')}
            </Button>
          </div>
        ) : (
          <form onSubmit={add} noValidate className="flex flex-col gap-4">
            <NameField label={t('adminName')} value={name} error={fieldError(problem, 'fullName', errorText)} onValue={setName} />
            <Field
              label={t('adminEmail')}
              type="email"
              inputMode="email"
              ltr
              autoComplete="off"
              value={email}
              error={fieldError(problem, 'email', errorText)}
              onChange={(e) => setEmail(e.target.value)}
            />
            {problem && !problem.field ? <Notice tone="error">{errorText(problem)}</Notice> : null}
            <Button type="submit" size="lg" block loading={busy}>
              {busy ? tc('saving') : t('addAdmin')}
            </Button>
          </form>
        )}
      </Sheet>
    </Card>
  );
}
