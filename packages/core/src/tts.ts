import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { Caption } from './captions';
import { captionsFromText, captionsFromVtt } from './captions';
import { runCmd, pythonCmd } from './proc';
import { repoFile } from './paths';

export type Synth = { src: string; durationMs: number; captions: Caption[]; engine: 'edge-tts' | 'sapi' };

export function ttsConfig(): { voice: string; rate: string; provider: string; cacheDir: string } {
  return {
    voice: process.env.TTS_VOICE ?? 'en-US-MichelleNeural',
    rate: process.env.TTS_RATE ?? '-5%',
    // auto = try edge-tts then fall back to SAPI; sapi = force offline
    provider: process.env.TTS_PROVIDER ?? 'auto',
    cacheDir: process.env.TTS_CACHE_DIR ?? repoFile('storage/cache/tts'),
  };
}

/** Keyed by the exact inputs that change the audio, so other edits are free. */
export function ttsCacheKey(text: string, cfg: { voice: string; rate: string }): string {
  return createHash('sha256').update(`${cfg.voice}|${cfg.rate}|${text.trim()}`).digest('hex');
}

export async function probeDurationMs(file: string): Promise<number> {
  const { stdout } = await runCmd('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file,
  ]);
  return Math.round(parseFloat(stdout.trim()) * 1000);
}

/** Windows speech API -> wav -> mp3. Always available on Windows, fully offline. */
async function synthViaSapi(text: string, mp3Path: string): Promise<void> {
  const wav = path.join(path.dirname(mp3Path), `${path.basename(mp3Path, '.mp3')}.wav`);
  const ps1 = repoFile('scripts/speak.ps1');
  await runCmd('powershell.exe', [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1, '-Text', text, '-Out', wav,
  ]);
  await runCmd('ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '128k', mp3Path,
  ]);
  try {
    unlinkSync(wav);
  } catch {
    /* best effort */
  }
}

function usableMp3(file: string): boolean {
  try {
    return statSync(file).size > 1000;
  } catch {
    return false;
  }
}

/**
 * Synthesize one narration line.
 * Prefers edge-tts (nicer voices, word timings); falls back to the offline
 * Windows speech API when edge-tts is blocked or unavailable.
 */
export async function synthLine(
  id: string,
  text: string,
  dir: string,
  voiceOverride?: string,
): Promise<Synth> {
  const cfg = ttsConfig();
  const voice = voiceOverride ?? cfg.voice;
  const mp3 = path.join(dir, `${id}.mp3`);
  const vtt = path.join(dir, `${id}.vtt`);
  mkdirSync(dir, { recursive: true });
  mkdirSync(cfg.cacheDir, { recursive: true });

  let engine: Synth['engine'] | null = null;

  // A cached clip is copied into this video's audio dir so each video stays
  // self-contained for export. Only cache what the configured voice produced.
  if (!voiceOverride && cfg.provider !== 'sapi') {
    const key = ttsCacheKey(text, cfg);
    const cached = path.join(cfg.cacheDir, `${key}.mp3`);
    if (usableMp3(cached)) {
      copyFileSync(cached, mp3);
      const cachedVtt = path.join(cfg.cacheDir, `${key}.vtt`);
      if (existsSync(cachedVtt)) copyFileSync(cachedVtt, vtt);
      engine = 'edge-tts';
    }
  }

  if (!engine) {
    const py = pythonCmd();
    if (cfg.provider === 'sapi') {
      engine = 'sapi';
      await synthViaSapi(text, mp3);
    } else {
      try {
        await runCmd(py, ['-m', 'edge_tts', '--voice', voice, `--rate=${cfg.rate}`, '--text', text,
                          '--write-media', mp3, '--write-subtitles', vtt]);
        if (!usableMp3(mp3)) throw new Error('edge-tts produced no audio');
        engine = 'edge-tts';
        const key = ttsCacheKey(text, cfg);
        copyFileSync(mp3, path.join(cfg.cacheDir, `${key}.mp3`));
        if (existsSync(vtt)) copyFileSync(vtt, path.join(cfg.cacheDir, `${key}.vtt`));
      } catch {
        engine = 'sapi';
        await synthViaSapi(text, mp3);
      }
    }
  }

  const durationMs = await probeDurationMs(mp3);
  const vttExists = (() => {
    try {
      return statSync(vtt).size > 0;
    } catch {
      return false;
    }
  })();
  const captions = vttExists ? captionsFromVtt(readFileSync(vtt, 'utf8')) : captionsFromText(text, durationMs);

  return { src: mp3, durationMs, captions, engine };
}
