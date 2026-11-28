/** Split normalised paper text into LLM-sized chunks without breaking equations. */

export type Chunk = { heading: string; text: string };

const HEADING_RE = /^(#{1,3})\s+(.*)$/m;

function dollarCount(s: string): number {
  return (s.match(/\$\$/g) ?? []).length;
}

/** Last paragraph boundary at or before `max`, never inside a $$...$$ block. */
function safeCut(text: string, max: number): number {
  let cut = text.lastIndexOf('\n\n', max);
  if (cut <= 0) cut = max;
  while (cut > 1 && dollarCount(text.slice(0, cut)) % 2 !== 0) {
    const next = text.indexOf('\n\n', cut + 1);
    if (next === -1) return text.length;
    cut = next;
  }
  return cut;
}

export function chunkMarkdown(md: string, maxChars = 12000): Chunk[] {
  const sections = md
    .split(/(?=^#{1,3}\s)/m)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: Chunk[] = [];
  let heading = 'Introduction';
  let buf = '';

  const flush = () => {
    if (buf.trim()) chunks.push({ heading, text: buf.trim() });
    buf = '';
  };

  for (const sec of sections) {
    const m = HEADING_RE.exec(sec);
    if (m?.[2]) {
      // A new heading always starts a new chunk; short sections stay whole.
      if (buf.trim()) flush();
      heading = m[2].trim();
    }

    buf = buf ? `${buf}\n\n${sec}` : sec;

    while (buf.length > maxChars) {
      const cut = safeCut(buf, maxChars);
      chunks.push({ heading, text: buf.slice(0, cut).trim() });
      buf = buf.slice(cut).trim();
    }
  }
  flush();
  return chunks;
}

/**
 * Merge chunks so a long paper does not cost one LLM call per section.
 * Greedy: keep adding sections while under `budget` characters.
 */
export function regroupChunks(chunks: Chunk[], maxGroups = 10, budget = 9000): Chunk[] {
  if (chunks.length <= maxGroups) return chunks;
  const groups: Chunk[] = [];
  let heading = '';
  let text = '';
  for (const c of chunks) {
    if (!heading) heading = c.heading;
    if (text && text.length + c.text.length > budget) {
      groups.push({ heading, text });
      heading = c.heading;
      text = c.text;
    } else {
      text = text ? `${text}\n\n${c.text}` : c.text;
    }
  }
  if (text) groups.push({ heading, text });
  // Still too many? Recurse with a larger budget.
  return groups.length <= maxGroups ? groups : regroupChunks(groups, maxGroups, budget * 2);
}
