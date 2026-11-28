import { describe, expect, it } from 'vitest';
import { latexToMarkdown, parseArxivId } from './arxiv';

describe('parseArxivId', () => {
  it('accepts bare ids, arxiv: prefixes and both URL forms', () => {
    expect(parseArxivId('1706.03762')).toBe('1706.03762');
    expect(parseArxivId('arXiv:1706.03762v7')).toBe('1706.03762v7');
    expect(parseArxivId('https://arxiv.org/abs/1706.03762')).toBe('1706.03762');
    expect(parseArxivId('https://arxiv.org/pdf/1706.03762v3')).toBe('1706.03762v3');
  });

  it('accepts alphaXiv links, which people paste from the source they are reading', () => {
    expect(parseArxivId('https://www.alphaxiv.org/abs/2611.17334')).toBe('2611.17334');
    expect(parseArxivId('https://alphaxiv.org/pdf/2611.17334v2')).toBe('2611.17334v2');
    expect(parseArxivId('https://www.alphaxiv.org/overview/1706.03762')).toBe('1706.03762');
  });

  it('rejects anything else', () => {
    expect(parseArxivId('attention.pdf')).toBeNull();
    expect(parseArxivId('')).toBeNull();
  });
});

describe('latexToMarkdown', () => {
  const tex = `\\documentclass{article}
\\begin{document}
\\section{Introduction}
Recurrent models \\textbf{suffer} from sequential computation.
\\subsection{Method}
We minimise \\eqref{eq:loss} as:
\\[
  \\mathcal{L} = \\frac{1}{N} \\sum_{i=1}^{N} \\left( y_i - \\hat{y}_i \\right)^2
\\]
and inline $x^2 + y^2 = z^2$ works too.
\\begin{itemize}
\\item First point
\\item Second point
\\end{itemize}
\\end{document}`;

  it('keeps LaTeX equations intact, including fractions and sums', () => {
    const md = latexToMarkdown(tex);
    expect(md).toContain('$$\n');
    expect(md).toContain('\\frac{1}{N}');
    expect(md).toContain('\\sum_{i=1}^{N}');
    expect(md).toContain('$x^2 + y^2 = z^2$');
  });

  it('turns sections into markdown headings', () => {
    const md = latexToMarkdown(tex);
    expect(md).toContain('# Introduction');
    expect(md).toContain('## Method');
  });

  it('drops labels and citation commands but keeps prose', () => {
    const md = latexToMarkdown(tex);
    expect(md).not.toContain('\\eqref');
    expect(md).not.toContain('\\cite');
    expect(md).toContain('sequential computation');
    expect(md).toContain('**suffer**');
  });

  it('converts numbered math environments into display equations', () => {
    const md = latexToMarkdown('\\begin{document}\n\\begin{equation}\nE = mc^2\n\\end{equation}\n\\end{document}');
    expect(md).toContain('$$E = mc^2$$');
  });

  it('drops the LaTeX preamble instead of leaking package options', () => {
    const md = latexToMarkdown(`\\documentclass{article}
\\usepackage{natbib} % allow utf-8 input % use 8-bit T1 fonts
\\newcommand{\\x}{y}
\\begin{document}
\\section{Introduction}
Real content follows here.
\\end{document}`);
    expect(md).toContain('Real content follows here.');
    expect(md).not.toContain('natbib');
    expect(md).not.toContain('utf-8');
    expect(md).not.toContain('newcommand');
  });

  it('strips trailing TeX after \end{document}', () => {
    expect(latexToMarkdown('\\begin{document}\nBody text.\n\\end{document}\n% trailing note')).not.toContain('trailing');
  });

  it('renders itemised lists as bullets', () => {
    expect(latexToMarkdown(tex)).toContain('- First point');
  });

  it('does not leak stray braces or command names into prose', () => {
    const md = latexToMarkdown(tex);
    const prose = md.replace(/\$\$[\s\S]*?\$\$/g, '').replace(/\$[^$\n]*\$/g, '');
    expect(prose).not.toMatch(/\\[a-zA-Z]+/);
    expect(prose).not.toContain('{');
  });
});
