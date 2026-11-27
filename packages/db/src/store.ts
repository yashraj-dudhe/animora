import { and, asc, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { VideoRecord, VideoStore } from '@animora/core/store';
import { db } from './client.js';
import { jobs, videos, type JobRow } from './schema.js';

type VideoRow = typeof videos.$inferSelect;

function rowToRecord(row: VideoRow): VideoRecord {
  return {
    id: row.id,
    status: row.status,
    stage: row.stage,
    pct: row.pct,
    error: row.error,
    name: row.name,
    sourcePath: row.sourcePath,
    sourceText: row.sourceText,
    assets: row.assets,
    spec: row.spec,
    audio: row.audio,
    timeline: row.timeline,
    outPath: row.outPath,
  };
}

export const store: VideoStore = {
  async get(id) {
    const row = db.select().from(videos).where(eq(videos.id, id)).get();
    return row ? rowToRecord(row) : null;
  },
  async patch(id, fields) {
    const { id: _ignore, ...rest } = fields;
    db.update(videos).set(rest).where(eq(videos.id, id)).run();
  },
};

export function createVideo(input: {
  id: string;
  name?: string;
  sourcePath?: string | null;
}): VideoRow {
  const now = new Date();
  db.insert(videos)
    .values({ id: input.id, name: input.name ?? null, sourcePath: input.sourcePath ?? null, createdAt: now, updatedAt: now })
    .run();
  return db.select().from(videos).where(eq(videos.id, input.id)).get()!;
}

export function enqueueJob(videoId: string, kind: string): void {
  const now = new Date();
  db.insert(jobs).values({ id: randomUUID(), videoId, kind, createdAt: now, updatedAt: now }).run();
}

/** Atomically claim the oldest pending job. Returns null when the queue is empty. */
export function claimNextJob(): JobRow | null {
  const pending = db.select().from(jobs).where(eq(jobs.status, 'pending')).orderBy(asc(jobs.createdAt)).limit(1).get();
  if (!pending) return null;
  const res = db
    .update(jobs)
    .set({ status: 'running', attempts: pending.attempts + 1, updatedAt: new Date() })
    .where(and(eq(jobs.id, pending.id), eq(jobs.status, 'pending')))
    .run();
  return res.changes === 1 ? { ...pending, status: 'running' } : null;
}

export function finishJob(id: string, error?: string): void {
  db.update(jobs)
    .set(error ? { status: 'failed', error } : { status: 'done', error: null, updatedAt: new Date() })
    .where(eq(jobs.id, id))
    .run();
}
