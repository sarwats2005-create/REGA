import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { config } from 'dotenv';

/** Loads .env.local (then .env) for scripts run with tsx. */
export function loadEnv(): void {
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
