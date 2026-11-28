import { describe, expect, it } from 'vitest';
import { chunkMarkdown, regroupChunks } from './chunk';

describe('regroupChunks', () => {
  const many = Array.from({ length: 24 }, (_, i) => ({
    heading: `Section ${i}`,
    text: 'x'.repeat(500),
  }));

  it('leaves a small set of chunks alone', () => {
    const few = [{ heading: 'A', text: 'hello' }];
    expect(regroupChunks(few, 10)).toEqual(few);
  });

  it('caps the number of groups and keeps every character', () => {
    const grouped = regroupChunks(many, 8, 2000);
    expect(grouped.length).toBeLessThanOrEqual(8);
    const squashWs = (s: string) => s.replace(/\s+/g, '');
    expect(squashWs(grouped.map((g) => g.text).join(''))).toBe(squashWs(many.map((m) => m.text).join('')));
  });

  it('preserves order and uses a real heading per group', () => {
    const grouped = regroupChunks(many, 6, 1200);
    expect(grouped[0]?.heading).toBe('Section 0');
    expect(grouped[grouped.length - 1]?.heading).toMatch(/^Section \d+$/);
  });
});

describe('chunkMarkdown', () => {
  it('labels chunks with their nearest heading', () => {
    const out = chunkMarkdown('# Intro\nhello\n\n# Method\nworld');
    expect(out.map((c) => c.heading)).toEqual(['Intro', 'Method']);
  });

  it('never returns a chunk longer than maxChars unless one paragraph alone exceeds it', () => {
    const long = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} with some words.`).join('\n\n');
    const out = chunkMarkdown(`# Big\n${long}`, 300);
    expect(out.every((c) => c.text.length <= 300 || !c.text.includes('\n\n'))).toBe(true);
  });

  it('does not split inside a $$...$$ equation block', () => {
    const eq = '$$\n\\frac{a}{b} + \\sum_{i=1}^{n} x_i\n$$';
    const pad = Array.from({ length: 20 }, () => 'filler sentence to push us past the limit').join('\n\n');
    const out = chunkMarkdown(`# Eq\n${eq}\n\n${pad}`, 200);
    const joined = out.map((c) => c.text).join('\n\n');
    expect(joined).toContain('\\frac{a}{b}');
    expect(joined).toContain('\\sum_{i=1}^{n}');
    for (const c of out) expect(((c.text.match(/\$\$/g) ?? []).length) % 2).toBe(0);
  });

  it('handles input with no headings', () => {
    expect(chunkMarkdown('just text')[0]?.heading).toBe('Introduction');
  });
});
