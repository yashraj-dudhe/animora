import type { Scene, VideoSpec } from './schema/video';
import type { Caption } from './captions';

/**
 * The timeline is derived FROM the narration, never the other way round:
 * each scene lasts exactly as long as its voiceover clip (plus a fixed gap).
 * That is what keeps lip-sync drift at zero.
 */

export type AudioClip = { src: string; durationMs: number; captions: Caption[] };
export type TimedScene = { scene: Scene; startFrame: number; durationFrames: number; audioSrc?: string };
export type Timeline = { scenes: TimedScene[]; durationFrames: number; subtitles: Caption[] };

export const FPS = 30;

/** Frame rate the renderer will actually use; the timeline must be built with
 * the same value or audio drifts. */
export function renderFps(): number {
  return Number(process.env.RENDER_FPS ?? 24);
}
export const GAP_FRAMES = Math.round(FPS * 0.25);
export const WORDS_PER_SEC = 2.6;

/** Duration used when a scene has no synthesized audio yet. */
export function fallbackFrames(voiceover: string, fps = FPS): number {
  const words = voiceover.trim().split(/\s+/).length;
  return Math.max(3 * fps, Math.ceil((words / WORDS_PER_SEC) * fps) + fps);
}

export function buildTimeline(
  spec: VideoSpec,
  audio: Record<string, AudioClip>,
  fps = FPS,
): Timeline {
  const scenes: TimedScene[] = [];
  const subtitles: Caption[] = [];
  let cursor = 0;

  spec.scenes.forEach((scene, i) => {
    const clip = audio[String(i)];
    const durationFrames = clip
      ? Math.round((clip.durationMs / 1000) * fps)
      : fallbackFrames(scene.voiceover, fps);

    scenes.push({ scene, startFrame: cursor, durationFrames, audioSrc: clip?.src });

    if (clip) {
      const offsetMs = (cursor / fps) * 1000;
      for (const c of clip.captions) {
        subtitles.push({ startMs: offsetMs + c.startMs, endMs: offsetMs + c.endMs, text: c.text });
      }
    }
    cursor += durationFrames + GAP_FRAMES;
  });

  return { scenes, durationFrames: Math.max(0, cursor - GAP_FRAMES), subtitles };
}

/** Rough spoken length, used for the duration guardrails. */
export function estimateSeconds(spec: VideoSpec): number {
  return spec.scenes.reduce((acc, s) => acc + fallbackFrames(s.voiceover) / FPS, 0);
}
