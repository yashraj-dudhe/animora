/** Subtitle helpers: edge-tts emits WebVTT, Remotion's subtitle component wants SRT. */

export type Caption = { startMs: number; endMs: number; text: string };

/** Split a seconds-with-fraction component ("02.500" or "02,500") into milliseconds. */
function parseSeconds(v: string): number {
  const [sec, frac = ''] = v.replace(',', '.').trim().split('.');
  return Number(sec) * 1000 + Number(((frac + '000').slice(0, 3)) || 0);
}

function tsToMs(raw: string): number {
  // Accepts HH:MM:SS.mmm, MM:SS.mmm and SS.mmm
  const parts = raw.trim().split(':');
  if (parts.length === 3) {
    const [h, m, rest] = parts as [string, string, string];
    return Number(h) * 3_600_000 + Number(m) * 60_000 + parseSeconds(rest);
  }
  if (parts.length === 2) {
    const [m, rest] = parts as [string, string];
    return Number(m) * 60_000 + parseSeconds(rest);
  }
  return parseSeconds(parts[0]!);
}

function pad(n: number, len = 2): string {
  return String(n).padStart(len, '0');
}

export function formatSrtTs(ms: number): string {
  const total = Math.max(0, Math.round(ms));
  const h = Math.floor(total / 3_600_000);
  const m = Math.floor((total % 3_600_000) / 60_000);
  const s = Math.floor((total % 60_000) / 1000);
  const millis = total % 1000;
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(millis, 3)}`;
}

/** Convert WebVTT to SRT. Tolerates missing hours, NOTE blocks and STYLE headers. */
export function vttToSrt(vtt: string): string {
  const lines = vtt.replace(/\r\n?/g, '\n').split('\n');
  const cues: Caption[] = [];
  let i = 0;
  let inNote = false;
  while (i < lines.length) {
    const line = lines[i]!;
    if (/^NOTE\b/.test(line.trim())) {
      inNote = true;
      i++;
      continue;
    }
    if (inNote) {
      if (line.trim() === '') inNote = false;
      i++;
      continue;
    }
    const arrow = line.indexOf('-->');
    if (arrow === -1) {
      i++;
      continue;
    }
    const start = tsToMs(line.slice(0, arrow));
    const end = tsToMs(line.slice(arrow + 3).trim().split(/\s+/)[0]!);
    i++;
    const textLines: string[] = [];
    while (i < lines.length && lines[i]!.trim() !== '') {
      textLines.push(lines[i]!.trim());
      i++;
    }
    if (textLines.length) cues.push({ startMs: start, endMs: end, text: textLines.join(' ') });
  }
  return cues
    .map((c, n) => `${n + 1}\n${formatSrtTs(c.startMs)} --> ${formatSrtTs(c.endMs)}\n${c.text}\n`)
    .join('\n');
}

export function parseSrt(srt: string): Caption[] {
  return srt
    .replace(/\r\n?/g, '\n')
    .split(/\n\n+/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const lines = block.split('\n');
      const timing = lines.find((l) => l.includes('-->'));
      if (!timing) return null;
      const [a, b] = timing.split('-->') as [string, string];
      const text = lines.filter((l) => l !== timing && !/^\d+$/.test(l.trim())).join(' ');
      return { startMs: tsToMs(a), endMs: tsToMs(b.trim().split(/\s+/)[0]!), text };
    })
    .filter((c): c is Caption => c !== null);
}

export function captionsFromVtt(vtt: string): Caption[] {
  return parseSrt(vttToSrt(vtt));
}

/**
 * Fallback for TTS engines without word timings (e.g. the Windows speech API):
 * split the narration into sentences and allocate time proportionally to length.
 */
export function captionsFromText(text: string, totalMs: number): Caption[] {
  const sentences = text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter((s) => s.trim().length > 0);
  if (!sentences.length || totalMs <= 0) return [];
  const weights = sentences.map((s) => s.length);
  const sum = weights.reduce((a, b) => a + b, 0);
  let cursor = 0;
  return sentences.map((s, i) => {
    const span = Math.round((weights[i]! / sum) * totalMs);
    const startMs = cursor;
    cursor += span;
    return { startMs, endMs: Math.min(totalMs, startMs + span), text: s.trim() };
  });
}
