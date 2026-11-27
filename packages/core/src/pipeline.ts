import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { extractPdf, storagePath } from './extract.js';
import { llmAvailable } from './llm.js';
import { normalizePaper } from './normalize.js';
import { offlineScript } from './offline.js';
import { outlinePaper } from './prompts/outline.js';
import { storyboardSection } from './prompts/storyboard.js';
import { chunkMarkdown } from './chunk.js';
import { repairSpec } from './repair.js';
import { assembleSpec } from './spec.js';
import { checkDuration, filterValidScenes, validateSpec, type ValidateCtx } from './validate.js';
import { synthLine, type Synth } from './tts.js';
import type { ProgressReporter, VideoRecord, VideoStore } from './store.js';
import type { VideoSpec } from './schema/video.js';

export type PipelineCtx = {
  videoId: string;
  store: VideoStore;
  report: ProgressReporter;
};

export function videoDir(videoId: string): string {
  return storagePath('videos', videoId);
}

async function load(ctx: PipelineCtx): Promise<VideoRecord> {
  const row = await ctx.store.get(ctx.videoId);
  if (!row) throw new Error(`video ${ctx.videoId} not found`);
  return row;
}

/** Build the script: LLM path when a key exists, grounded offline path otherwise. */
async function writeScript(row: VideoRecord, ctx: PipelineCtx, assets: ValidateCtx['assets'], sourceText: string): Promise<VideoSpec> {
  if (!llmAvailable()) {
    await ctx.report('storyboarding', 25, 'no LLM key configured, using the grounded offline writer');
    return offlineScript({ markdown: sourceText, title: row.name ?? '', assets });
  }

  await ctx.report('outlining', 15, 'outlining the paper');
  const chunks = chunkMarkdown(sourceText, 10000);
  const headings = chunks.map((c) => c.heading);
  const outline = await outlinePaper({
    paperTitle: row.name ?? 'Untitled paper',
    abstract: chunks[0]?.text.slice(0, 2000) ?? '',
    headings,
    sample: sourceText.slice(0, 4000),
  });

  await ctx.report('storyboarding', 30, 'storyboarding each section');
  const sections = [];
  const glossary = [...outline.glossary];
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]!;
    const made = await storyboardSection({
      paperTitle: row.name ?? 'Untitled paper',
      outline,
      glossary,
      sectionHeading: chunk.heading,
      sectionClaim: outline.sections[i]?.claim ?? chunk.heading,
      sourceText: chunk.text,
      assets,
    });
    sections.push(made);
    for (const g of made.glossaryAdditions) glossary.push(g);
    await ctx.report('storyboarding', Math.min(55, 30 + Math.round((i / chunks.length) * 25)));
  }

  return assembleSpec({
    outline,
    sections,
    paperTitle: row.name ?? 'Untitled paper',
    assets,
  });
}

/**
 * Run the script half of the pipeline: extract -> outline/storyboard -> validate -> voice.
 * Idempotent: each stage is skipped when its artifact is already stored.
 */
export async function runPipeline(ctx: PipelineCtx): Promise<void> {
  let row = await load(ctx);

  if (!row.sourceText) {
    if (!row.sourcePath || !existsSync(row.sourcePath)) throw new Error('source PDF is missing');
    await ctx.report('extracting', 5, 'extracting text and figures');
    const extracted = await extractPdf(row.sourcePath, videoDir(row.id));
    row = {
      ...row,
      sourceText: normalizePaper(extracted.markdown),
      assets: extracted.assets,
    };
    await ctx.store.patch(row.id, { sourceText: row.sourceText, assets: row.assets });
  }

  const sourceText = row.sourceText!;
  const assets = row.assets;

  if (!row.spec) {
    let spec = await writeScript(row, ctx, assets, sourceText);

    await ctx.report('validating', 58, 'checking every formula against the paper');
    const verdict = validateSpec(spec, { assets, sourceText });
    if (!verdict.ok) {
      spec = await repairSpec(spec, verdict.errors, { assets, sourceText }, async (prompt) => {
        const { generateJson, llmConfig } = await import('./llm.js');
        const { z } = await import('zod');
        const { SceneSchema } = await import('./schema/video.js');
        return generateJson(prompt, z.object({ scenes: z.array(SceneSchema) }), llmConfig().model);
      });
      const second = validateSpec(spec, { assets, sourceText });
      const base = second.ok ? second.spec : spec;
      const kept = filterValidScenes(base, { assets, sourceText });
      if (kept.scenes.length < 3) {
        throw new Error(`validation failed: ${(second.ok ? [] : second.errors).join('; ').slice(0, 300)}`);
      }
      spec = kept;
    }

    const duration = checkDuration(spec);
    if (!duration.ok) throw new Error(duration.error);

    row = { ...row, spec };
    await ctx.store.patch(row.id, { spec, status: 'ready', stage: 'validating', pct: 60 });
  }

  const spec = row.spec!;

  if (!row.audio || Object.keys(row.audio).length < spec.scenes.length) {
    await ctx.report('voicing', 62, 'synthesising narration');
    const outDir = join(videoDir(row.id), 'audio');
    const audio: Record<string, Synth> = {};
    for (let i = 0; i < spec.scenes.length; i++) {
      audio[String(i)] = await synthLine(`scene-${String(i)}`, spec.scenes[i]!.voiceover, outDir);
      await ctx.report('voicing', Math.min(80, 62 + Math.round((i / spec.scenes.length) * 18)));
    }
    row = { ...row, audio };
    await ctx.store.patch(row.id, { audio, status: 'ready', stage: 'voicing', pct: 82 });
  }

  await ctx.store.patch(row.id, { status: 'ready', stage: 'ready', pct: 85 });
  await ctx.report('ready', 85, 'ready to render');
}
