import React from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

type Part = { text: string; hi: boolean };

/** Split tex into plain/highlighted runs, preserving order and verbatim text. */
export function splitHighlights(tex: string, highlights: string[]): Part[] {
  if (!highlights.length) return [{ text: tex, hi: false }];
  const parts: Part[] = [];
  let rest = tex;
  while (rest.length) {
    let earliest = -1;
    let found = '';
    for (const h of highlights) {
      if (!h) continue;
      const i = rest.indexOf(h);
      if (i !== -1 && (earliest === -1 || i < earliest)) {
        earliest = i;
        found = h;
      }
    }
    if (earliest === -1) {
      parts.push({ text: rest, hi: false });
      break;
    }
    if (earliest > 0) parts.push({ text: rest.slice(0, earliest), hi: false });
    parts.push({ text: found, hi: true });
    rest = rest.slice(earliest + found.length);
  }
  return parts;
}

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

/**
 * Render TeX to HTML. Returns null when the snippet is not valid LaTeX —
 * callers then show it as plain type instead of KaTeX's red error colour.
 */
export function renderTex(tex: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(stripDelimiters(tex), { throwOnError: true, output: 'html', displayMode });
  } catch {
    return null;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** One equation, optionally highlighting substrings, via KaTeX. */
export const TeX: React.FC<{ tex: string; highlight?: string[]; fontSize?: number }> = ({
  tex,
  highlight = [],
  fontSize = 44,
}) => {
  const html = React.useMemo(() => renderTex(tex, true), [tex]);
  const body = stripDelimiters(tex);

  if (html === null) {
    // Not typesettable (paper text flattened by a converter) — show it plainly
    // rather than flashing red at the viewer.
    return (
      <div style={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: fontSize * 0.72, lineHeight: 1.5 }}>
        {tex}
      </div>
    );
  }

  if (highlight.length) {
    return (
      <div style={{ fontSize, fontFamily: 'Georgia, serif' }}>
        {splitHighlights(body, highlight).map((p, i) => {
          const seg = renderTex(p.text, false);
          return (
            <span
              key={i}
              style={
                p.hi ? { background: 'rgba(90,169,255,0.25)', borderRadius: 6, padding: '0 6px' } : undefined
              }
            >
              {seg === null ? <span dangerouslySetInnerHTML={{ __html: escapeHtml(p.text) }} /> : <span dangerouslySetInnerHTML={{ __html: seg }} />}
            </span>
          );
        })}
      </div>
    );
  }

  return <div style={{ fontSize }} dangerouslySetInnerHTML={{ __html: html }} />;
};
