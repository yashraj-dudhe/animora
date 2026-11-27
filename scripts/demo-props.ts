/**
 * Build a props file for an existing extracted paper, so the renderer can be
 * exercised without running the whole web+worker stack.
 *   tsx scripts/demo-props.ts <paperDir> <outProps.json> [title]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { offlineScript } from '../packages/core/src/offline.js';
import { buildTimeline } from '../packages/core/src/timeline.js';

const [paperDir, outPath, title] = process.argv.slice(2);
if (!paperDir || !outPath) throw new Error('usage: demo-props.ts <paperDir> <outProps.json> [title]');

const markdown = readFileSync(`${paperDir}/paper.md`, 'utf8');
const manifest = JSON.parse(readFileSync(`${paperDir}/manifest.json`, 'utf8')) as {
  assets: { id: string; path: string; page: number; width: number; height: number }[];
};

const spec = offlineScript({ markdown, title: title ?? '', assets: manifest.assets });
const timeline = buildTimeline(spec, {});

mkdirSync(outPath.slice(0, outPath.lastIndexOf('/')) || '.', { recursive: true });
writeFileSync(outPath, JSON.stringify({ spec, timeline, audio: {} }, null, 2));

console.log(`scenes=${spec.scenes.length} durationFrames=${timeline.durationFrames} (~${Math.round(timeline.durationFrames / 30)}s)`);
