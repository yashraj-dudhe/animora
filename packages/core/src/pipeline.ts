import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { extractPdf, storagePath } from './extract';
import { llmAvailable } from './llm';
import { normalizePaper } from './normalize';
import { offlineScript, extractEquations, firstSentences } from './offline';
import { outlinePaper } from './prompts/outline';
import { storyboardSection, type SectionScenes } from './prompts/storyboard';
import { chunkMarkdown, regroupChunks, type Chunk } from './chunk';
import { repairSpec } from './repair';
import { assembleSpec } from './spec';
import { checkDuration, filterValidScenes, validateSpec, type ValidateCtx } from './validate';
import { synthLine, type Synth } from './tts';
import type { ProgressReporter, VideoRecord, VideoStore } from './store';
import type { VideoSpec, Scene } from './schema/video';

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

/** Run `limit` tasks at a time, preserving input order. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const i = cursor++;
      out[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return out;
}

/** Grounded fallback for one section when the model call fails. */
function fallbackSectionScenes(chunk: Chunk): SectionScenes {
  const sentences = firstSentences(chunk.text, 3, 90);
  const equations = extractEquations(chunk.text);
  const scenes: Scene[] = [];
  if (sentences.length) {
    scenes.push({
      kind: 'point',
      heading: chunk.heading,
      bullets: sentences.slice(0, 4),
      voiceover: sentences[0]!,
    });
  }
  for (const tex of equations.slice(0, 2)) {
    scenes.push({
      kind: 'equation',
      heading: chunk.heading,
      steps: [{ tex, highlight: [] }],
      voiceover: 'The paper states this expression directly, so we keep it exactly as written.',
    });
  }
  if (!scenes.length) {
    scenes.push({
      kind: 'point',
      heading: chunk.heading,
      bullets: [chunk.heading],
      voiceover: `In this section, the paper discusses ${chunk.heading.toLowerCase()}.`,
    });
  }
  return { scenes: scenes.slice(0, 8), glossaryAdditions: [] };
}

/** Build the script: LLM path when a key exists, grounded offline path otherwise. */
async function writeScript(row: VideoRecord, ctx: PipelineCtx, assets: ValidateCtx['assets'], sourceText: string): Promise<VideoSpec> {
  if (!llmAvailable()) {
    await ctx.report('storyboarding', 25, 'no LLM key configured, using the grounded offline writer');
    return offlineScript({ markdown: sourceText, title: row.name ?? '', assets });
  }

  await ctx.report('outlining', 15, 'outlining the paper');
  const chunks = regroupChunks(chunkMarkdown(sourceText, 10000), 10);
  const headings = chunks.map((c) => c.heading);
  const outline = await outlinePaper({
    paperTitle: row.name ?? 'Untitled paper',
    abstract: chunks[0]?.text.slice(0, 2000) ?? '',
    headings,
    sample: sourceText.slice(0, 4000),
  });

  await ctx.report('storyboarding', 30, 'storyboarding each section');
  // Reasoning models take minutes per call; three in flight keeps wall time sane.
  let done = 0;
  const glossary = [...outline.glossary];
  const sections = await mapLimit(chunks, 3, async (chunk, i) => {
    let made: SectionScenes;
    try {
      made = await storyboardSection({
        paperTitle: row.name ?? 'Untitled paper',
        outline,
        glossary,
        sectionHeading: chunk.heading,
        sectionClaim: outline.sections[i]?.claim ?? chunk.heading,
        sourceText: chunk.text,
        assets,
      });
    } catch (err) {
      // One bad section must not lose the whole paper.
      await ctx.report('storyboarding', Math.min(55, 30 + Math.round((done / chunks.length) * 25)), `section "${chunk.heading}" fell back (${err instanceof Error ? err.message.slice(0, 80) : 'error'})`);
      made = fallbackSectionScenes(chunk);
    }
    for (const g of made.glossaryAdditions) glossary.push(g);
    done += 1;
    await ctx.report('storyboarding', Math.min(55, 30 + Math.round((done / chunks.length) * 25)));
    return made;
  });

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
      await ctx.report('validating', 59, `${verdict.errors.length} grounding problems found`);

      // Try the model first; if it cannot repair, drop the ungrounded scenes
      // rather than losing the whole video.
      let repaired: VideoSpec | null = null;
      if (llmAvailable()) {
        try {
          repaired = await repairSpec(spec, verdict.errors, { assets, sourceText }, async (prompt) => {
            const { generateJson, llmConfig } = await import('./llm');
            const { z } = await import('zod');
            const { SceneSchema } = await import('./schema/video');
            return generateJson(prompt, z.object({ scenes: z.array(SceneSchema) }), llmConfig().model);
          });
        } catch (err) {
          await ctx.report('validating', 59, `repair unavailable: ${err instanceof Error ? err.message.slice(0, 100) : 'error'}`);
        }
      }

      const base = repaired ?? spec;
      const second = validateSpec(base, { assets, sourceText });
      const candidate = second.ok ? second.spec : filterValidScenes(base, { assets, sourceText });
      if (candidate.scenes.length < 3) {
        throw new Error(`validation failed: ${(second.ok ? verdict.errors : second.errors).slice(0, 5).join('; ').slice(0, 300)}`);
      }
      spec = candidate;
    }

    const duration = checkDuration(spec);
    if (!duration.ok) throw new Error(duration.error);

    row = { ...row, spec };
    await ctx.store.patch(row.id, { spec, status: 'validating', stage: 'validating', pct: 60 });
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
