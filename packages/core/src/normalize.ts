/**
 * Clean raw PDF-to-markdown output into something an LLM can reason about
 * without being confused by page furniture.
 */

const ARXIV_LINE = /^\s*arxiv:\s*\d{4}\.\d{4,5}(v\d+)?(\s*\[[^\]]*\])?\s*$/i;
const REFERENCES_HEADING = /\n(?=#+\s*(references|bibliography|works cited)\b)/i;

export function normalizePaper(markdown: string): string {
  let md = markdown.replace(/\r\n?/g, '\n');

  // Cut everything from the References heading onwards.
  md = md.split(REFERENCES_HEADING)[0] ?? md;

  // Repair words hyphenated across a line break: "in-\nformation" -> "information".
  md = md.replace(/(\w)-\n(\w)/g, '$1$2');

  // Find running headers/footers: short lines repeated verbatim many times.
  const lines = md.split('\n');
  const counts = new Map<string, number>();
  for (const line of lines) {
    const t = line.trim();
    if (t.length < 6 || t.length > 70) continue;
    if (/^[-*#>|]/.test(t)) continue;
    if (/\.\.\./.test(t)) continue;
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  const repeated = new Set(
    [...counts.entries()].filter(([, n]) => n >= 4).map(([t]) => t),
  );
  md = lines.filter((l) => !repeated.has(l.trim())).join('\n');

  // Drop standalone page-number lines, but only when they sit alone between blanks
  // (so numeric table cells survive).
  md = md.replace(/\n{2,}\s*\d{1,4}\s*\n{2,}/g, '\n\n');

  md = md
    .split('\n')
    .filter((l) => !ARXIV_LINE.test(l))
    .join('\n');

  return md.replace(/\n{3,}/g, '\n\n').trim();
}
