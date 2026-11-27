import { describe, expect, it } from 'vitest';
import { normalizePaper } from './normalize.js';

const HEADER = 'Journal of Imaginary Results · Vol 12 · 2024';

describe('normalizePaper', () => {
  it('removes repeated running headers', () => {
    const input = ['', HEADER, 'body one', '', HEADER, 'body two', '', HEADER, 'body three', '', HEADER, ''].join(
      '\n',
    );
    const out = normalizePaper(input);
    expect(out).not.toContain(HEADER);
    expect(out).toContain('body two');
  });

  it('repairs hyphenated line breaks', () => {
    expect(normalizePaper('in-\nformation')).toBe('information');
  });

  it('drops the bibliography tail', () => {
    const input = 'Real content here.\n\n# References\n\n[1] Someone, 2020.\n';
    expect(normalizePaper(input)).toBe('Real content here.');
  });

  it('drops isolated page numbers but keeps table cells', () => {
    const input = 'Before.\n\n42\n\nAfter.\n\n| a | b |\n|---|---|\n| 7 | 9 |';
    const out = normalizePaper(input);
    expect(out).not.toContain('\n42\n');
    expect(out).toContain('| 7 | 9 |');
  });

  it('strips arXiv identifier lines', () => {
    expect(normalizePaper('arXiv:1706.03762v7 [cs.CL]\n\nTitle')).toBe('Title');
  });
});
