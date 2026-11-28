import { describe, expect, it } from 'vitest';
import { buildTimeline, estimateSeconds, fallbackFrames, FPS, renderFps } from './timeline';
import type { VideoSpec } from './schema/video';

const spec: VideoSpec = {
  title: 'T',
  paperTitle: 'P',
  field: 'AI-ML',
  palette: 'blue',
  sources: [],
  glossary: [],
  scenes: [
    { kind: 'point', heading: 'a', bullets: ['x'], voiceover: 'one two three four' },
    { kind: 'point', heading: 'b', bullets: ['y'], voiceover: 'five six' },
  ],
};

describe('fallbackFrames', () => {
  it('is at least three seconds', () => {
    expect(fallbackFrames('hi')).toBe(3 * FPS);
  });

  it('scales with word count', () => {
    expect(fallbackFrames('one two three four five six seven eight nine ten')).toBe(
      Math.ceil((10 / 2.6) * FPS) + FPS,
    );
  });
});

describe('buildTimeline', () => {
  it('uses fallback durations and accumulates the gap when no audio exists', () => {
    const tl = buildTimeline(spec, {});
    expect(tl.scenes[0]?.durationFrames).toBe(fallbackFrames('one two three four'));
    expect(tl.scenes[1]?.startFrame).toBe(tl.scenes[0]!.durationFrames + Math.round(FPS * 0.25));
    expect(tl.subtitles).toEqual([]);
  });

  it('derives scene duration from the audio clip length', () => {
    const tl = buildTimeline(spec, {
      '0': { src: 'a.mp3', durationMs: 2000, captions: [] },
    });
    expect(tl.scenes[0]?.durationFrames).toBe(60);
    expect(tl.scenes[1]?.startFrame).toBe(60 + Math.round(FPS * 0.25));
    expect(tl.durationFrames).toBeGreaterThan(60);
  });

  it('shifts captions by the scene start', () => {
    const tl = buildTimeline(spec, {
      '1': { src: 'b.mp3', durationMs: 1000, captions: [{ startMs: 100, endMs: 400, text: 'hi' }] },
    });
    const startSec = (tl.scenes[1]!.startFrame / FPS) * 1000;
    expect(tl.subtitles[0]?.startMs).toBe(startSec + 100);
    expect(tl.subtitles[0]?.endMs).toBe(startSec + 400);
  });
});

describe('renderFps', () => {
  it('matches the renderer default so audio cannot drift out of sync', () => {
    delete process.env.RENDER_FPS;
    expect(renderFps()).toBe(24);
    const spec24 = buildTimeline(spec, { '1': { src: 'b.mp3', durationMs: 2000, captions: [] } }, renderFps());
    const spec30 = buildTimeline(spec, { '1': { src: 'b.mp3', durationMs: 2000, captions: [] } }, 30);
    expect(spec24.durationFrames).toBeLessThan(spec30.durationFrames);
    // a 2 s clip at 24 fps plus one gap must be exactly 48 + GAP frames
    expect(spec24.scenes[1]!.durationFrames).toBe(Math.round((2000 / 1000) * 24));
  });
});

describe('estimateSeconds', () => {
  it('sums fallback durations', () => {
    expect(estimateSeconds(spec)).toBeCloseTo(
      (fallbackFrames('one two three four') + fallbackFrames('five six')) / FPS,
      6,
    );
  });
});
