import { cpSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import type { RenderProps } from './types';

/** Walk up from cwd until the workspace root; scripts run from packages/* too. */
function repoRoot(): string {
  let dir = process.cwd();
  for (let i = 0; i < 5; i++) {
    if (existsSync(path.join(dir, 'pnpm-workspace.yaml'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

/**
 * Remotion can only load media from its public/ directory, so every audio clip
 * and figure referenced by the spec is copied there and its path rewritten to
 * a public-relative one. Idempotent: the same destination is overwritten.
 *
 * A referenced file that cannot be resolved aborts the render naming it,
 * instead of silently producing a video with missing figures.
 */
export function prepareMedia(props: RenderProps, videoId: string): RenderProps {
  const publicDir = path.resolve(process.cwd(), 'public');
  const destDir = path.join(publicDir, 'media', videoId);
  mkdirSync(destDir, { recursive: true });

  const copy = (input: string): string => {
    const candidates = path.isAbsolute(input)
      ? [input]
      : [path.resolve(repoRoot(), input), path.resolve(process.cwd(), input)];
    const abs = candidates.find((c) => existsSync(c));
    if (!abs) throw new Error(`render asset not found: ${input}`);
    const rel = path.posix.join('media', videoId, path.basename(abs));
    cpSync(abs, path.join(publicDir, rel));
    return rel;
  };

  return {
    spec: { ...props.spec, sources: props.spec.sources.map((s) => ({ ...s, path: copy(s.path) })) },
    audio: Object.fromEntries(
      Object.entries(props.audio).map(([k, v]) => [k, { ...v, src: copy(v.src) }]),
    ),
    timeline: {
      ...props.timeline,
      scenes: props.timeline.scenes.map((s) => (s.audioSrc ? { ...s, audioSrc: copy(s.audioSrc) } : s)),
    },
  };
}
