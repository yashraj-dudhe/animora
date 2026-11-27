import type { Asset, Scene, VideoSpec } from './schema/video.js';
import { VideoSpecSchema } from './schema/video.js';
import { filterValidScenes, sceneProblems, validateSpec, type ValidateCtx } from './validate.js';

export type RepairFn = (prompt: string) => Promise<unknown>;

export function buildRepairPrompt(spec: VideoSpec, errors: string[], ctx: ValidateCtx): string {
  const assetList = ctx.assets.map((a) => `- ${a.id} (page ${a.page}, ${a.width}x${a.height})`).join('\n');
  return [
    'You are repairing a JSON video storyboard for a research-paper explainer.',
    'The following scenes failed validation:',
    errors.map((e) => `- ${e}`).join('\n'),
    '',
    'Current scenes (JSON):',
    JSON.stringify(spec.scenes),
    '',
    `Available figures (use ONLY these assetIds, or drop the figure scene):${assetList || ' none'}`,
    '',
    'Rules: equation `tex` must be copied VERBATIM from the paper text below; highlights must be substrings of the tex.',
    'Return JSON of the form {"scenes": [ ...corrected scenes... ]} keeping the same scene kinds and voiceovers unless a voiceover is the problem.',
    '',
    'Paper text excerpt:',
    ctx.sourceText.slice(0, 12000),
  ].join('\n');
}

/**
 * Ask the model to repair invalid scenes (at most `attempts` times).
 * If it still fails, drop the ungrounded scenes instead of failing the job.
 */
export async function repairSpec(
  spec: VideoSpec,
  errors: string[],
  ctx: ValidateCtx,
  fixer: RepairFn,
  attempts = 2,
): Promise<VideoSpec> {
  let current = spec;
  let lastErrors = errors;

  for (let i = 0; i < attempts; i++) {
    const fixed = await fixer(buildRepairPrompt(current, lastErrors, ctx));
    const candidate = VideoSpecSchema.safeParse({ ...current, scenes: (fixed as { scenes?: unknown }).scenes });
    if (!candidate.success) break;

    const res = validateSpec(candidate.data, ctx);
    if (res.ok) return res.spec;
    current = candidate.data;
    lastErrors = res.errors;
  }

  const fallback = filterValidScenes(current, ctx);
  if (fallback.scenes.length >= 3) return fallback;
  // Too much was ungrounded; surface the errors so the pipeline can report them.
  throw new Error(`storyboard could not be grounded: ${lastErrors.join('; ').slice(0, 500)}`);
}

/** Convenience for tests and callers: is this single scene usable? */
export function isSceneUsable(scene: Scene, ctx: ValidateCtx): boolean {
  return sceneProblems(scene, ctx).length === 0;
}
