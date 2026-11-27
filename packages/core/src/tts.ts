import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Caption } from './captions.js';
import { captionsFromVtt } from './captions.js';
import { runCmd } from './proc.js';

export type Synth = { src: string; durationMs: number; captions: Caption[] };

export async function probeDurationMs(file: string): Promise<number> {
  const { stdout } = await runCmd('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file,
  ]);
  return Math.round(parseFloat(stdout.trim()) * 1000);
}

/**
 * Synthesize one narration line with edge-tts.
 * Produces an mp3 and a WebVTT sidecar with word-level timings.
 */
export async function synthLine(
  id: string,
  text: string,
  dir: string,
  voice = process.env.TTS_VOICE ?? 'en-US-AndrewMultilingualNeural',
): Promise<Synth> {
  const mp3 = path.join(dir, `${id}.mp3`);
  const vtt = path.join(dir, `${id}.vtt`);
  const py = process.env.PY ?? 'python';
  await runCmd(py, ['-m', 'edge_tts', '--voice', voice, '--rate=+0%', '--text', text,
                    '--write-media', mp3, '--write-subtitles', vtt]);
  const durationMs = await probeDurationMs(mp3);
  const vttText = readFileSync(vtt, 'utf8');
  return { src: mp3, durationMs, captions: captionsFromVtt(vttText) };
}
