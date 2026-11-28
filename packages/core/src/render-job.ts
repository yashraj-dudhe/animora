import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildTimeline, renderFps } from './timeline';
import { runCmd } from './proc';
import type { ProgressReporter, VideoRecord, VideoStore } from './store';

export type RenderCtx = { videoId: string; store: VideoStore; report: ProgressReporter };

const repoRoot = () => process.env.ANIMORA_ROOT ?? process.cwd();

/**
 * Turn an approved script into an mp4: lay out the timeline from the narration,
 * hand the props to the Remotion renderer, and record the output path.
 */
export async function renderJob(ctx: RenderCtx): Promise<string> {
  const row = await ctx.store.get(ctx.videoId);
  if (!row) throw new Error(`video ${ctx.videoId} not found`);
  if (!row.spec || !row.sourceText) throw new Error('nothing to render: the script is missing');
  if (!row.audio) throw new Error('nothing to render: narration has not been synthesised');

  const spec = row.spec;
  const dir = path.join(path.resolve(process.env.STORAGE_DIR ?? './storage'), 'videos', ctx.videoId);
  mkdirSync(dir, { recursive: true });
  const outPath = path.join(dir, `${ctx.videoId}.mp4`);

  const timeline = buildTimeline(spec, row.audio, renderFps());
  await ctx.store.patch(ctx.videoId, {
    timeline,
    status: 'rendering',
    stage: 'rendering',
    pct: 88,
    outPath,
  });

  const propsPath = path.join(dir, 'props.json');
  writeFileSync(
    propsPath,
    JSON.stringify({ spec, timeline, audio: row.audio }, null, 2),
    'utf8',
  );

  await ctx.report('rendering', 90, 'rendering frames');
  await runCmd(
    'pnpm',
    ['--filter', '@animora/renderer', 'render', propsPath, outPath],
    { cwd: repoRoot() },
  );

  await ctx.store.patch(ctx.videoId, { status: 'done', stage: 'done', pct: 100, outPath });
  await ctx.report('done', 100, `rendered ${path.basename(outPath)}`);
  return outPath;
}

export type { VideoRecord };
