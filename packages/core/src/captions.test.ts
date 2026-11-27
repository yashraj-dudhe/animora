import { describe, expect, it } from 'vitest';
import { captionsFromText, captionsFromVtt, parseSrt, vttToSrt } from './captions.js';

const VTT = `WEBVTT

NOTE this is a comment

00:00.120 --> 00:02.500
Hello there,
welcome back

00:03.000 --> 00:05.250 align:middle
Second caption
`;

describe('vttToSrt', () => {
  it('drops the header and NOTE blocks', () => {
    const srt = vttToSrt(VTT);
    expect(srt).not.toContain('WEBVTT');
    expect(srt).not.toContain('NOTE');
    expect(srt).toContain('-->');
  });

  it('converts timestamps to HH:MM:SS,mmm', () => {
    expect(vttToSrt('WEBVTT\n\n00:00.120 --> 00:02.500\nHi')).toContain('00:00:00,120 --> 00:00:02,500');
  });

  it('joins multi-line cue text', () => {
    const caps = captionsFromVtt(VTT);
    expect(caps[0]?.text).toBe('Hello there, welcome back');
  });

  it('round-trips through parseSrt', () => {
    const caps = captionsFromVtt(VTT);
    expect(caps).toHaveLength(2);
    expect(caps[0]?.startMs).toBe(120);
    expect(caps[0]?.endMs).toBe(2500);
    expect(caps[1]?.startMs).toBe(3000);
  });

  it('handles full HH:MM:SS.mmm timestamps', () => {
    expect(vttToSrt('WEBVTT\n\n00:01:02.500 --> 00:01:04.000\nHi')).toContain('00:01:02,500 --> 00:01:04,000');
  });

  it('ignores cues with no text', () => {
    expect(captionsFromVtt('WEBVTT\n\n00:00.000 --> 00:01.000\n\n\n')).toHaveLength(0);
  });
});

describe('captionsFromText', () => {
  it('splits on sentence boundaries and covers the whole clip', () => {
    const caps = captionsFromText('One two three. Four five. Six seven eight nine.', 3000);
    expect(caps).toHaveLength(3);
    expect(caps[0]?.startMs).toBe(0);
    expect(caps[caps.length - 1]?.endMs).toBeLessThanOrEqual(3000);
    for (let i = 1; i < caps.length; i++) {
      expect(caps[i]?.startMs).toBeGreaterThanOrEqual(caps[i - 1]!.endMs - 1);
    }
  });

  it('gives longer sentences proportionally more time', () => {
    const [a, b] = captionsFromText('Short one. A much longer second sentence here.', 3000);
    expect((b!.endMs - b!.startMs) > (a!.endMs - a!.startMs)).toBe(true);
  });

  it('returns nothing without text or duration', () => {
    expect(captionsFromText('', 1000)).toEqual([]);
    expect(captionsFromText('Hello there.', 0)).toEqual([]);
  });
});
