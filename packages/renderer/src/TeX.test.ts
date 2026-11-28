import { describe, expect, it } from 'vitest';
import { renderTex, stripDelimiters } from '../src/TeX';

describe('stripDelimiters', () => {
  it('removes the LaTeX delimiters paper extraction keeps', () => {
    expect(stripDelimiters('$h_t$')).toBe('h_t');
    expect(stripDelimiters('$$E = mc^2$$')).toBe('E = mc^2');
    expect(stripDelimiters('\\[a+b\\]')).toBe('a+b');
    expect(stripDelimiters('\\(x\\)')).toBe('x');
    expect(stripDelimiters('a + b')).toBe('a + b');
  });

  it('leaves a lone delimiter alone rather than corrupting the formula', () => {
    expect(stripDelimiters('$')).toBe('$');
    expect(stripDelimiters('$x')).toBe('$x');
  });
});

describe('renderTex', () => {
  it('typesets delimited LaTeX into HTML', () => {
    const html = renderTex('$h_t$', true);
    expect(html).toBeTruthy();
    expect(html).toContain('katex');
    expect(html).not.toContain('$h_t$');
  });

  it('returns null for text KaTeX cannot parse', () => {
    expect(renderTex('\\notarealcommand{a}', false)).toBeNull();
  });
});
