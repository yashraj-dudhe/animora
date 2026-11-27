import type { Asset, Scene, VideoSpec } from './schema/video.js';
import { VideoSpecSchema } from './schema/video.js';
import { estimateSeconds } from './timeline.js';

export type ValidationResult = { ok: true; spec: VideoSpec } | { ok: false; errors: string[] };
export type ValidateCtx = { assets: Asset[]; sourceText: string };

/**
 * Loose normalisation used only for the "is this formula actually in the paper?"
 * check. Whitespace, HTML tags and TeX grouping punctuation are ignored.
 */
export const squash = (s: string): string =>
  s
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\{([^{}]*)\}/g, '$1')
    .replace(/\s+/g, '')
    .replace(/[\\$]/g, '');

/** Problems attributable to one scene (empty array == grounded). */
export function sceneProblems(scene: Scene, ctx: ValidateCtx): string[] {
  const out: string[] = [];
  const assetIds = new Set(ctx.assets.map((a) => a.id));
  const flat = squash(ctx.sourceText);

  if (scene.kind === 'figure' && !assetIds.has(scene.assetId)) {
    out.push(`unknown assetId "${scene.assetId}"`);
  }
  if (scene.kind === 'equation') {
    scene.steps.forEach((step, j) => {
      if (!flat.includes(squash(step.tex))) {
        out.push(`steps[${j}] tex not found in source: ${step.tex.slice(0, 60)}`);
      }
      for (const h of step.highlight) {
        if (!step.tex.includes(h)) out.push(`steps[${j}] highlight "${h}" is not a substring of tex`);
      }
    });
  }
  return out;
}

export function validateSpec(spec: unknown, ctx: ValidateCtx): ValidationResult {
  const parsed = VideoSpecSchema.safeParse(spec);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    };
  }
  const errors: string[] = [];
  parsed.data.scenes.forEach((scene, i) => {
    for (const p of sceneProblems(scene, ctx)) errors.push(`scenes[${i}] (${scene.kind}): ${p}`);
  });
  return errors.length ? { ok: false, errors } : { ok: true, spec: parsed.data };
}

/** Drop every scene that fails grounding; keep the rest of the video intact. */
export function filterValidScenes(spec: VideoSpec, ctx: ValidateCtx): VideoSpec {
  return {
    ...spec,
    scenes: spec.scenes.filter((s) => sceneProblems(s, ctx).length === 0),
  };
}

export const MIN_SECONDS = 60;
export const MAX_SECONDS = 720;

export function checkDuration(spec: VideoSpec): { ok: true } | { ok: false; error: string } {
  const secs = estimateSeconds(spec);
  if (secs > MAX_SECONDS) {
    return { ok: false, error: `estimated runtime ${Math.round(secs / 60)} min exceeds the ${MAX_SECONDS / 60} min limit` };
  }
  if (secs < MIN_SECONDS) {
    return { ok: false, error: `estimated runtime ${Math.round(secs)} s is below the ${MIN_SECONDS} s minimum` };
  }
  return { ok: true };
}
