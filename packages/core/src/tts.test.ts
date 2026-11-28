import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { synthLine, ttsCacheKey, ttsConfig } from './tts';

let dir: string;
let savedEnv: Record<string, string | undefined>;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'animora-tts-'));
  savedEnv = Object.fromEntries(
    ['TTS_CACHE_DIR', 'TTS_PROVIDER', 'TTS_VOICE', 'TTS_RATE'].map((k) => [k, process.env[k]]),
  );
});

afterEach(() => {
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  rmSync(dir, { recursive: true, force: true });
});

/** A real mp3 so ffprobe can read a duration. */
function silentMp3(file: string, seconds = 1): void {
  mkdirSync(path.dirname(file), { recursive: true });
  execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi',
    '-i', `anullsrc=r=24000:cl=mono`, '-t', String(seconds), '-codec:a', 'libmp3lame', file]);
}

describe('ttsConfig', () => {
  it('defaults to a natural neural voice and a slower teaching rate', () => {
    const cfg = ttsConfig();
    expect(cfg.voice).toBe('en-US-MichelleNeural');
    expect(cfg.rate).toBe('-5%');
    expect(cfg.provider).toBe('auto');
  });
});

describe('ttsCacheKey', () => {
  it('is stable for identical input and changes with any input that changes audio', () => {
    const base = { voice: 'v', rate: 'r' };
    expect(ttsCacheKey('hello world', base)).toBe(ttsCacheKey('hello world', base));
    expect(ttsCacheKey('hello world', base)).not.toBe(ttsCacheKey('hello there', base));
    expect(ttsCacheKey('hello world', { voice: 'other', rate: 'r' })).not.toBe(ttsCacheKey('hello world', base));
    expect(ttsCacheKey('hello world', { voice: 'v', rate: '+0%' })).not.toBe(ttsCacheKey('hello world', base));
  });

  it('ignores surrounding whitespace so reflowed text still hits the cache', () => {
    expect(ttsCacheKey('  hello  ', { voice: 'v', rate: 'r' })).toBe(ttsCacheKey('hello', { voice: 'v', rate: 'r' }));
  });
});

describe('synthLine cache', () => {
  it('reuses an earlier clip without calling the provider', async () => {
    const cacheDir = path.join(dir, 'cache');
    const outDir = path.join(dir, 'audio');
    process.env.TTS_CACHE_DIR = cacheDir;
    process.env.TTS_PROVIDER = 'auto';
    process.env.TTS_VOICE = 'en-US-MichelleNeural';
    process.env.TTS_RATE = '-5%';

    const key = ttsCacheKey('a cached line of narration', ttsConfig());
    silentMp3(path.join(cacheDir, `${key}.mp3`), 1);

    const started = Date.now();
    const clip = await synthLine('scene-0', 'a cached line of narration', outDir);
    expect(clip.engine).toBe('edge-tts');
    expect(clip.durationMs).toBeGreaterThan(800);
    expect(readFileSync(clip.src)).toEqual(readFileSync(path.join(cacheDir, `${key}.mp3`)));
    // a provider call takes seconds; a cache copy is instant
    expect(Date.now() - started).toBeLessThan(3000);
    delete process.env.TTS_CACHE_DIR;
  });

  it('does not use the cache when sapi is forced', async () => {
    const cacheDir = path.join(dir, 'cache');
    const outDir = path.join(dir, 'audio');
    process.env.TTS_CACHE_DIR = cacheDir;
    process.env.TTS_PROVIDER = 'sapi';
    const key = ttsCacheKey('forced offline', ttsConfig());
    silentMp3(path.join(cacheDir, `${key}.mp3`), 1);
    const clip = await synthLine('scene-0', 'forced offline', outDir);
    expect(clip.engine).toBe('sapi');
    expect(statSync(clip.src).size).toBeGreaterThan(1000);
    delete process.env.TTS_CACHE_DIR;
    delete process.env.TTS_PROVIDER;
  }, 60000);
});
