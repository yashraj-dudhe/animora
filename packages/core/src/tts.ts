import { readFileSync, statSync, unlinkSync } from 'node:fs';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Caption } from './captions';
import { captionsFromText, captionsFromVtt } from './captions';
import { runCmd, pythonCmd } from './proc';

export type Synth = { src: string; durationMs: number; captions: Caption[]; engine: 'edge-tts' | 'sapi' };

export async function probeDurationMs(file: string): Promise<number> {
  const { stdout } = await runCmd('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file,
  ]);
  return Math.round(parseFloat(stdout.trim()) * 1000);
}

/** Windows speech API -> wav -> mp3. Always available on Windows, fully offline. */
async function synthViaSapi(text: string, mp3Path: string): Promise<void> {
  const wav = path.join(path.dirname(mp3Path), `${path.basename(mp3Path, '.mp3')}.wav`);
  const ps1 = path.resolve(process.cwd(), 'scripts/speak.ps1');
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
  voice = process.env.TTS_VOICE ?? 'en-US-AndrewMultilingualNeural',
): Promise<Synth> {
  const mp3 = path.join(dir, `${id}.mp3`);
  const vtt = path.join(dir, `${id}.vtt`);
  mkdirSync(dir, { recursive: true });
  const py = pythonCmd();

  let engine: Synth['engine'];
  if (process.env.TTS_PROVIDER === 'sapi') {
    engine = 'sapi';
    await synthViaSapi(text, mp3);
  } else {
    try {
      await runCmd(py, ['-m', 'edge_tts', '--voice', voice, '--rate=+0%', '--text', text,
                        '--write-media', mp3, '--write-subtitles', vtt]);
      if (!usableMp3(mp3)) throw new Error('edge-tts produced no audio');
      engine = 'edge-tts';
    } catch {
      engine = 'sapi';
      await synthViaSapi(text, mp3);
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
