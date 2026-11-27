import { describe, expect, it } from 'vitest';
import { chunkMarkdown } from './chunk.js';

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
