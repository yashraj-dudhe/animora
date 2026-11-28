import { describe, expect, it } from 'vitest';
import { canRender, sanitizeTex, stripDelimiters, usableEquation } from './tex';

describe('stripDelimiters', () => {
  it('removes the delimiters paper extraction keeps', () => {
    expect(stripDelimiters('$h_t$')).toBe('h_t');
    expect(stripDelimiters('$$E = mc^2$$')).toBe('E = mc^2');
    expect(stripDelimiters('\\[a+b\\]')).toBe('a+b');
    expect(stripDelimiters('a + b')).toBe('a + b');
  });
});

describe('sanitizeTex', () => {
  it('drops labels, tags and cross-references that KaTeX cannot draw', () => {
    expect(sanitizeTex('H_{\\mathrm{eq}} = 2, \\label{eq:appx}')).toBe('H_{\\mathrm{eq}} = 2,');
    expect(sanitizeTex('x = 1 \\tag{1}')).toBe('x = 1');
    expect(sanitizeTex('y \\eqref{eq:loss}')).toBe('y');
  });

  it('removes spacing commands without touching the mathematics', () => {
    expect(sanitizeTex('a \\! \\; \\quad b')).toBe('a b');
  });

  it('converts text-mode super/subscripts into real ones', () => {
    expect(sanitizeTex('x\\textsuperscript{2}')).toBe('x^{2}');
    expect(sanitizeTex('x\\textsubscript{i}')).toBe('x_{i}');
  });

  it('flattens alignment markers and line breaks onto one line', () => {
    expect(sanitizeTex('\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}'))
      .toBe('\\begin{aligned} a ,\\;= b ,\\; c ,\\;= d \\end{aligned}');
  });
});

describe('canRender', () => {
  it('accepts real mathematics', () => {
    expect(canRender('$\\mathrm{Attention}(Q,K,V) = \\mathrm{softmax}(\\frac{QK^T}{\\sqrt{d_k}})V$')).toBe(true);
    expect(canRender('H_{\\mathrm{eq}} = \\frac{C}{c}, \\label{eq:x}')).toBe(true);
  });

  it('rejects fragments KaTeX cannot typeset', () => {
    expect(canRender('\\notarealcommand{x}')).toBe(false);
  });
});

describe('usableEquation', () => {
  it('keeps mathematics and drops table fragments and bare numbers', () => {
    expect(usableEquation('** & >[.5][.5]c**Avg.\\ VQA (\\%)')).toBe(false);
    expect(usableEquation('3.710^20')).toBe(false);
    expect(usableEquation('Held-out loss')).toBe(false);
    expect(usableEquation('\\mathcal{L}_{\\mathrm{clip}} = -\\frac{1}{2B}\\sum_{i=1}^{B} z_i^\\top w_i \\right)')).toBe(true);
    expect(usableEquation('d_k')).toBe(false); // a lone symbol explains nothing
    expect(usableEquation('d_k = \\sqrt{d_v}')).toBe(true);
  });
});
