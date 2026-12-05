import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { config } from 'dotenv';

/**
 * Loads settings for scripts run with tsx.
 *  1. `.env.test.local` (if it exists) WINS over everything: put your STAGING (test) Supabase project
 *     there, so seed / demo / privacy test never touch the live project.
 *  2. Then `.env.local`, then `.env` (they never replace a value that is already set).
 */
export function loadEnv(): void {
  const testFile = join(process.cwd(), '.env.test.local');
  if (existsSync(testFile)) {
    config({ path: testFile, quiet: true, override: true });
    console.log('Using the test project from .env.test.local');
  }
  for (const file of ['.env.local', '.env']) {
    const path = join(process.cwd(), file);
    if (existsSync(path)) config({ path, quiet: true });
  }
}

export function need(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`\n✗ Missing ${name} in .env.local (see .env.example and README step 3).\n`);
    process.exit(1);
  }
  return value;
}
