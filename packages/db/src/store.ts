import { and, asc, eq, inArray } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { VideoRecord, VideoStore } from '@animora/core/store';
import { db } from './client';
import { jobs, videos, type JobRow } from './schema';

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

/** Video statuses that mean "a job was requested". */
const WAITING_STATUSES = ['queued', 'rendering', 'voicing'];

/** Atomically claim the oldest pending job. Returns null when the queue is empty.
 * Jobs whose video is no longer waiting (already failed, rendered, or
 * superseded) are skipped, so a requeued zombie cannot starve real work. */
export function claimNextJob(): JobRow | null {
  const pending = db
    .select({ job: jobs })
    .from(jobs)
    .innerJoin(videos, eq(jobs.videoId, videos.id))
    .where(and(eq(jobs.status, 'pending'), inArray(videos.status, [...WAITING_STATUSES])))
    .orderBy(asc(jobs.createdAt))
    .limit(1)
    .get();
  if (!pending) return null;
  const row = pending.job;
  const res = db
    .update(jobs)
    .set({ status: 'running', attempts: row.attempts + 1, updatedAt: new Date() })
    .where(and(eq(jobs.id, row.id), eq(jobs.status, 'pending')))
    .run();
  return res.changes === 1 ? { ...row, status: 'running' } : null;
}

/** Statuses that mean "a worker was mid-flight". Anything left in them after a
 * restart is orphaned and must not sit in the UI as if it were progressing. */
const LIVE_STATUSES = [
  'queued',
  'extracting',
  'outlining',
  'storyboarding',
  'validating',
  'voicing',
  'rendering',
] as const;

/**
 * Call once at worker start: fail videos whose run was cut short and requeue
 * jobs that were claimed by the dead worker.
 */
export function recoverInterrupted(): { videos: number; jobs: number } {
  const v = db
    .update(videos)
    .set({
      status: 'failed',
      error: 'interrupted: the worker restarted before this finished',
      updatedAt: new Date(),
    })
    .where(inArray(videos.status, [...LIVE_STATUSES]))
    .run();
  const j = db
    .update(jobs)
    .set({ status: 'pending', updatedAt: new Date() })
    .where(eq(jobs.status, 'running'))
    .run();
  // Pending jobs belonging to a video we just failed have no future either.
  const stale = db
    .update(jobs)
    .set({ status: 'failed', error: 'superseded by a worker restart', updatedAt: new Date() })
    .where(
      and(
        eq(jobs.status, 'pending'),
        inArray(
          jobs.videoId,
          db.select({ id: videos.id }).from(videos).where(inArray(videos.status, ['failed'])),
        ),
      ),
    )
    .run();
  return { videos: v.changes, jobs: j.changes + stale.changes };
}

export function finishJob(id: string, error?: string): void {
  db.update(jobs)
    .set(error ? { status: 'failed', error } : { status: 'done', error: null, updatedAt: new Date() })
    .where(eq(jobs.id, id))
    .run();
}
