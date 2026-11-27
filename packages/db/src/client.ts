import 'dotenv/config';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';

const file = process.env.DB_FILE ?? './storage/animora.db';
if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });

export const sqlite = new Database(file);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');

// Every process (web, worker, scripts) gets a usable database on import.
sqlite.exec(schema.DDL);

export const db = drizzle(sqlite, { schema });
export { schema };
