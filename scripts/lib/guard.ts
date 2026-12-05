import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../src/types/database';
import { IDS } from './test-data';

const TEST_SCHOOLS: ReadonlySet<string> = new Set([IDS.schoolA, IDS.schoolB]);

/**
 * Safety lock for scripts that WRITE fake data (seed, demo, privacy test).
 * They only run on a database whose schools are all the fake Test School A / B.
 * As soon as a real school exists, the database is treated as live and the script stops.
 * Fix: put a separate test (staging) project in .env.test.local (see README).
 */
export async function assertFakeDataOnly(service: SupabaseClient<Database>, script: string): Promise<void> {
  const { data, error } = await service.from('schools').select('id, name');
  if (error) {
    console.error(`\n✗ ${script}: could not check the database (${error.message}).\n`);
    process.exit(1);
  }
  const real = (data ?? []).filter((school) => !TEST_SCHOOLS.has(school.id));
  if (real.length > 0) {
    console.error(
      `\n✗ ${script} stopped: this database has ${real.length} real school(s), so it is a LIVE database.\n` +
        '  Test scripts write fake data, so they only run on a test project.\n' +
        '  Put your test project keys in .env.test.local (see README, "Test project").\n',
    );
    process.exit(1);
  }
}
