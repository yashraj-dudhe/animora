import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { DDL, jobs, videos } from './schema.js';

type SqliteDb = import('better-sqlite3').Database;

let dir: string;
let client: SqliteDb;

beforeEach(async () => {
  vi.resetModules();
  dir = mkdtempSync(join(tmpdir(), 'animora-db-'));
  process.env.DB_FILE = join(dir, 'test.db');
  client = (await import('./client.js')).sqlite;
});

afterEach(() => {
  client?.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('sqlite store', () => {
  it('applies the same DDL that pnpm db:push runs', () => {
    client.exec(DDL);
    const tables = client
      .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all()
      .map((r) => (r as { name: string }).name);
    expect(tables).toContain('videos');
    expect(tables).toContain('jobs');
  });

  it('round-trips a video row with typed JSON columns', async () => {
    client.exec(DDL);
    const { db } = await import('./client.js');

    db.insert(videos)
      .values({
        id: 'v1',
        name: 'paper.pdf',
        status: 'ready',
        assets: [{ id: 'fig-01', path: 'f.png', page: 2, width: 800, height: 600 }],
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .run();

    const rows = db.select().from(videos).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe('ready');
    expect(rows[0]?.assets[0]?.id).toBe('fig-01');
  });

  it('claims jobs FIFO and records attempts', async () => {
    client.exec(DDL);
    const { db } = await import('./client.js');
    const now = Date.now();
    db.insert(jobs).values({ id: 'j1', videoId: 'v1', kind: 'script', createdAt: new Date(now - 2000), updatedAt: new Date(now - 2000) }).run();
    db.insert(jobs).values({ id: 'j2', videoId: 'v2', kind: 'script', createdAt: new Date(now), updatedAt: new Date(now) }).run();

    const next = db.select().from(jobs).orderBy(asc(jobs.createdAt)).limit(1).all();
    expect(next[0]?.id).toBe('j1');

    db.update(jobs).set({ status: 'running', attempts: 1 }).where(eq(jobs.id, 'j1')).run();
    const all = db.select().from(jobs).orderBy(asc(jobs.createdAt)).all();
    expect(all[0]?.status).toBe('running');
    expect(all[0]?.attempts).toBe(1);
  });
});
