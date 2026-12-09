import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { RoleShell } from '@/components/shell/RoleShell';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/States';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { importReady, loadImportResult, unfinishedImport } from '@/lib/import/load.server';
import { createServerSupabase } from '@/lib/supabase/server';
import { ImportFlow } from './ImportFlow';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'import' });
  return { title: t('title') };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ImportPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ batch?: string | string[]; already?: string | string[] }>;
}) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'admin');
  const t = await getTranslations('import');
  const supabase = await createServerSupabase();
  const back = { href: '/admin/students', label: t('backToStudents') };

  if (!(await importReady(supabase))) {
    return (
      <RoleShell role="admin" title={t('title')} back={back}>
        <Card>
          <ErrorState title={t('notReadyTitle')} body={t('notReadyBody')} />
        </Card>
      </RoleShell>
    );
  }

  const query = await searchParams;
  const batchId = typeof query.batch === 'string' && UUID.test(query.batch) ? query.batch : null;
  const result = batchId ? await loadImportResult(supabase, batchId) : null;
  const resume = result ? null : await unfinishedImport(supabase);

  return (
    <RoleShell role="admin" title={result?.finished ? t('finishedTitle') : t('title')} back={back}>
      <ImportFlow result={result} resume={resume} already={query.already === '1'} />
    </RoleShell>
  );
}
