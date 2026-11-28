import katex from 'katex';

/** Paper text carries LaTeX delimiters; KaTeX does not. */
export function stripDelimiters(tex: string): string {
  const t = tex.trim();
  const pairs: [string, string][] = [
    ['$$', '$$'],
    ['\\[', '\\]'],
    ['\\(', '\\)'],
    ['$', '$'],
  ];
  for (const [open, close] of pairs) {
    if (t.startsWith(open) && t.endsWith(close) && t.length > open.length + close.length - 1) {
      return t.slice(open.length, t.length - close.length).trim();
    }
  }
  return t;
}

const DROP_WITH_ARG = /\\(?:label|tag|bookmark|hyperref|eqref|ref|cite)\s*\{[^{}]*\}/g;
const SPACING = /\\(?:!|,|;|:|quad|qquad|hfill|hfil|smallskip|medskip|bigskip)\s*|\\\s/g;
const TEXT_SUP = /\\textsuperscript\s*\{([^{}]*)\}/g;
const TEXT_SUB = /\\textsubscript\s*\{([^{}]*)\}/g;

/**
 * Strip what KaTeX cannot draw (labels, tags, cross-references, spacing
 * commands, text-mode super/subscripts). Keeps the mathematics intact.
 */
export function sanitizeTex(tex: string): string {
  let s = stripDelimiters(tex);
  s = s.replace(DROP_WITH_ARG, '');
  s = s.replace(TEXT_SUP, (m, inner: string) => `^${inner.startsWith('{') ? inner : `{${inner}}`}`);
  s = s.replace(TEXT_SUB, (m, inner: string) => `_${inner.startsWith('{') ? inner : `{${inner}}`}`);
  // rows and alignment collapse onto one line; a placeholder keeps the
  // inserted separator from being eaten by the spacing pass below
  const ROW = '@@ROW@@';
  s = s.replace(/\\\\/g, ROW);
  s = s.replace(/&/g, ROW);
  // \left( \right) scale delimiters; KaTeX can size them itself
  s = s.replace(/\\(?:left|right)\s*/g, '');
  s = s.replace(SPACING, ' ');
  s = s.split(ROW).join(',\\;');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

/** True when KaTeX can actually typeset this fragment. */
export function canRender(tex: string): boolean {
  try {
    katex.renderToString(sanitizeTex(tex), { throwOnError: true, output: 'html', displayMode: true });
    return true;
  } catch {
    return false;
  }
}

/**
 * Table fragments and stray numbers frequently survive extraction as
 * "equations"; they render badly and explain nothing. Reject those so the
 * storyboard keeps only mathematics worth drawing.
 */
export function usableEquation(tex: string): boolean {
  const raw = tex.trim();
  // alignment and table markup that KaTeX would happily typeset as junk
  if (/&|\*\*|>\s*\[/.test(raw)) return false;
  const s = sanitizeTex(raw);
  if (s.length < 4) return false;
  if (/^[0-9\s.,^%()-]+$/.test(s)) return false; // bare numbers, e.g. `3.710^20`
  const renderable = canRender(s);
  if (!renderable) {
    // Flattened PDF maths often cannot be re-parsed; a statement with an equals
    // sign is still an equation, and the renderer shows it as plain text.
    return /=/.test(s);
  }
  // needs actual mathematics: a command, a super/subscript, or an equation
  return /\\/.test(s) || /[_^]\{?[A-Za-z0-9]/.test(s) || /=/.test(s);
}
