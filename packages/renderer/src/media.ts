import { cpSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import type { RenderProps } from './types';

/**
 * Remotion can only load media from its public/ directory, so every audio clip
 * and figure referenced by the spec is copied there and its path rewritten to
 * a public-relative one. Idempotent: the same destination is overwritten.
 */
export function prepareMedia(props: RenderProps, videoId: string): RenderProps {
  const publicDir = path.resolve(process.cwd(), 'public');
  const destDir = path.join(publicDir, 'media', videoId);
  mkdirSync(destDir, { recursive: true });

  const copy = (abs: string): string => {
    const rel = path.posix.join('media', videoId, path.basename(abs));
    if (existsSync(abs)) cpSync(abs, path.join(publicDir, rel));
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
