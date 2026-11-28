#!/usr/bin/env tsx
/**
 * Render entrypoint used by the worker.
 *   tsx src/cli.ts <props.json> <out.mp4> [--still=<frame>]
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition, renderStill } from '@remotion/renderer';
import type { RenderProps } from './types';
import { prepareMedia } from './media';

async function main() {
  const [propsPath, outPath, flag] = process.argv.slice(2);
  if (!propsPath || !outPath) throw new Error('usage: cli.ts <props.json> <out.mp4> [--still=<frame>]');

  const raw = JSON.parse(readFileSync(propsPath, 'utf8')) as RenderProps;
  const videoId = path.basename(outPath).replace(/\.[a-z0-9]+$/i, '');
  const props = prepareMedia(raw, videoId);

  const still = flag?.startsWith('--still=') ? Number(flag.split('=')[1]) : undefined;
  const entryPoint = path.resolve(process.cwd(), 'src/index.ts');
  const serveUrl = await bundle({
    entryPoint,
    onProgress: (p: number) => process.stdout.write(`\rbundle ${p}%\u001b[K`),
  });
  process.stdout.write('\n');

  if (still !== undefined) {
    const composition = await selectComposition({ serveUrl, id: 'Animora', inputProps: props });
    await renderStill({
      composition,
      serveUrl,
      output: outPath,
      frame: still,
      inputProps: props,
      imageFormat: 'png',
    });
    console.log(`still written to ${outPath}`);
    return;
  }

  const composition = await selectComposition({ serveUrl, id: 'Animora', inputProps: props });
  await renderMedia({
    composition,
    serveUrl,
    outputLocation: outPath,
    codec: 'h264',
    imageFormat: 'jpeg',
    jpegQuality: 92,
    inputProps: props,
    concurrency: Number(process.env.RENDER_CONCURRENCY ?? 6),
    crf: Number(process.env.RENDER_CRF ?? 23),
    timeoutInMilliseconds: 1_800_000,
    onProgress: ({ progress }: { progress: number }) =>
      process.stdout.write(`\rrender ${(progress * 100).toFixed(1)}%\u001b[K`),
  });
  process.stdout.write('\n');
  console.log(`video written to ${outPath}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
