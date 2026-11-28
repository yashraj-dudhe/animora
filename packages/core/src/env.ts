/**
 * Load the first environment file present, in precedence order. Next.js loads
 * `.env.local` by itself; every other entry point (worker, scripts) goes through
 * here so behaviour is identical everywhere.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { config } from 'dotenv';
import { repoRoot } from './paths';

for (const name of ['.env.local', '.env']) {
  const file = path.resolve(repoRoot(), name);
  if (existsSync(file)) config({ path: file, override: false });
}

export {};
