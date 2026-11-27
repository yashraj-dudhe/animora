import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import type { Asset, VideoSpec } from '@animora/core/schema/video';
import type { AudioClip, Timeline } from '@animora/core/timeline';

/**
 * Single-file SQLite schema. DDL lives here (not in generated migrations) so
 * `pnpm db:push` is one command and the drizzle table definitions cannot drift
 * from the physical schema.
 */
export const DDL = `
CREATE TABLE IF NOT EXISTS videos (
  id          TEXT PRIMARY KEY,
  status      TEXT NOT NULL DEFAULT 'queued',
  stage       TEXT NOT NULL DEFAULT 'queued',
  pct         INTEGER NOT NULL DEFAULT 0,
  error       TEXT,
  name        TEXT,
  source_path TEXT,
  source_text TEXT,
  assets      TEXT NOT NULL DEFAULT '[]',
  spec        TEXT,
  audio       TEXT,
  timeline    TEXT,
  out_path    TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS jobs (
  id         TEXT PRIMARY KEY,
  video_id   TEXT NOT NULL,
  kind       TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'pending',
  attempts   INTEGER NOT NULL DEFAULT 0,
  error      TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jobs_pending ON jobs(status, created_at);
`;

export const videos = sqliteTable('videos', {
  id: text('id').primaryKey(),
  status: text('status').notNull().default('queued'),
  stage: text('stage').notNull().default('queued'),
  pct: integer('pct').notNull().default(0),
  error: text('error'),
  name: text('name'),
  sourcePath: text('source_path'),
  sourceText: text('source_text'),
  assets: text('assets', { mode: 'json' }).$type<Asset[]>().notNull().default([]),
  spec: text('spec', { mode: 'json' }).$type<VideoSpec | null>(),
  audio: text('audio', { mode: 'json' }).$type<Record<string, AudioClip> | null>(),
  timeline: text('timeline', { mode: 'json' }).$type<Timeline | null>(),
  outPath: text('out_path'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});

export const jobs = sqliteTable('jobs', {
  id: text('id').primaryKey(),
  videoId: text('video_id').notNull(),
  kind: text('kind').notNull(),
  status: text('status').notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  error: text('error'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});

export type VideoRow = typeof videos.$inferSelect;
export type NewVideoRow = typeof videos.$inferInsert;
export type JobRow = typeof jobs.$inferSelect;

export const VIDEO_STATUSES = [
  'queued',
  'extracting',
  'outlining',
  'storyboarding',
  'validating',
  'voicing',
  'ready',
  'rendering',
  'done',
  'failed',
] as const;
export type VideoStatus = (typeof VIDEO_STATUSES)[number];
