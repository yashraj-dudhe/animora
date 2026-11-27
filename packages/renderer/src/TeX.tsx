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

/** Render one equation, optionally highlighting substrings, via KaTeX. */
export const TeX: React.FC<{ tex: string; highlight?: string[]; fontSize?: number }> = ({
  tex,
  highlight = [],
  fontSize = 44,
}) => {
  const html = React.useMemo(() => {
    try {
      return katex.renderToString(tex, { throwOnError: false, output: 'html', displayMode: true });
    } catch {
      return null;
    }
  }, [tex]);

  if (!html) {
    return <div style={{ fontFamily: 'monospace', fontSize }}>{tex}</div>;
  }

  // Highlighting needs per-token control KaTeX HTML does not give us, so when
  // highlights are requested we render segments ourselves instead.
  if (highlight.length) {
    return (
      <div style={{ fontSize, fontFamily: 'Georgia, serif' }}>
        {splitHighlights(tex, highlight).map((p, i) => (
          <span
            key={i}
            style={
              p.hi
                ? { background: 'rgba(90,169,255,0.25)', borderRadius: 6, padding: '0 6px' }
                : undefined
            }
          >
            <span dangerouslySetInnerHTML={{ __html: renderPlain(p.text) }} />
          </span>
        ))}
      </div>
    );
  }

  return <div style={{ fontSize }} dangerouslySetInnerHTML={{ __html: html }} />;
};

function renderPlain(tex: string): string {
  try {
    return katex.renderToString(tex, { throwOnError: false, output: 'html' });
  } catch {
    return escapeHtml(tex);
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
