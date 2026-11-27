import { db, sqlite } from '@animora/db/client';
import { DDL } from '@animora/db/schema';

// Idempotent: every API route can rely on the tables existing.
let ensured = false;
export function ensureSchema(): void {
  if (ensured) return;
  sqlite.exec(DDL);
  ensured = true;
}

export { db, sqlite };
