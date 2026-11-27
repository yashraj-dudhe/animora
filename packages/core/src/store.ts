import type { Asset, VideoSpec } from './schema/video.js';
import type { AudioClip, Timeline } from './timeline.js';

/** The subset of the video row the pipeline needs, so core never imports the db package. */
export type VideoRecord = {
  id: string;
  status: string;
  stage: string;
  pct: number;
  error: string | null;
  name: string | null;
  sourcePath: string | null;
  sourceText: string | null;
  assets: Asset[];
  spec: VideoSpec | null;
  audio: Record<string, AudioClip> | null;
  timeline: Timeline | null;
  outPath: string | null;
};

export interface VideoStore {
  get(id: string): Promise<VideoRecord | null>;
  patch(id: string, fields: Partial<VideoRecord>): Promise<void>;
}

export type ProgressReporter = (stage: string, pct: number, message?: string) => void | Promise<void>;

export const STAGES = [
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
