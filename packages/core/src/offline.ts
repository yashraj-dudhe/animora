import type { Asset, Scene, VideoSpec } from './schema/video';
import { VideoSpecSchema } from './schema/video';
import { usableEquation } from './tex';

/**
 * Offline script writer.
 *
 * Used when no LLM_API_KEY is configured. It never invents anything: headings,
 * sentences and equations are lifted verbatim from the extracted paper, and
 * figures are only referenced when they were actually extracted. The result is
 * plainer than the LLM path, but it is grounded by construction.
 */

export type Section = { heading: string; text: string };

/** Sentences that are document furniture rather than content. */
const BOILERPLATE =
  /(provided proper attribution|permission to reproduce|all rights reserved|copyright holder|preprint|submitted to|arxiv:\s*\d|this work is licensed)/i;

/** Truncate to n characters without cutting through a word. */
export const MAX_LEN = (s: string, n: number) => {
  if (s.length <= n) return s;
  const head = s.slice(0, n);
  const cut = Math.max(head.lastIndexOf('. '), head.lastIndexOf(', '), head.lastIndexOf(' '));
  return `${head.slice(0, cut > 40 ? cut : n - 1).trimEnd()}…`;
};

/** Prose markers: an equation rarely contains whole English clauses. */
const PROSE_WORD =
  /\b(the|and|of|with|this|that|which|where|while|function|compute|computed|computes|model|models|paper|section|given|sequence|sequences|input|inputs|output|outputs|values|queries|keys)\b/i;

/** Math-ish and not prose: the gate that keeps junk out of equation scenes. */
export const isEquationCandidate = (t: string): boolean =>
  t.length <= 240 && /[\\^_=<>]/.test(t) && !PROSE_WORD.test(t);

/**
 * Clean an equation candidate. Unlike `stripMarkdown` this keeps `_`, `^`,
 * braces and backslashes intact — they are maths, not markdown emphasis.
 */
export const cleanEquation = (s: string): string =>
  s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/** Remove markdown emphasis and stray HTML tags left behind by the PDF converter. */
export function stripMarkdown(s: string): string {
  return s
    .replace(/<\/?(?:sup|sub|u|br|div|span)[^>]*>/gi, ' ')
    .replace(/[*_]{1,3}/g, '')
    .replace(/\\([{}])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitSections(markdown: string): Section[] {
  const parts = markdown
    .split(/(?=^#{1,3}\s)/m)
    .map((s) => s.trim())
    .filter(Boolean);
  const out: Section[] = [];
  let heading = 'Introduction';
  for (const part of parts) {
    const m = /^(#{1,3})\s+(.+)$/m.exec(part);
    if (m?.[2]) heading = stripMarkdown(m[2]);
    const body = part.replace(/^#{1,3}\s+.+$/m, '').trim();
    if (body) out.push({ heading, text: body });
  }
  return out;
}

const PICTURE_TEXT = /<!-- Start of picture text -->([\s\S]*?)<!-- End of picture text -->/g;

/** Every equation found in the paper, verbatim, deduplicated. */
export function extractEquations(markdown: string, max = 12): string[] {
  const out: string[] = [];
  const keep = (t: string): void => {
    // usableEquation drops table fragments (`** & >[..]**Avg.`), bare numbers
    // and lone symbols that KaTeX either cannot draw or would draw meaninglessly.
    if (usableEquation(t)) out.push(t);
  };

  // LaTeX source survives in some converters.
  for (const m of markdown.matchAll(/\$\$([\s\S]+?)\$\$/g)) {
    keep(cleanEquation(m[1]!));
  }
  // Inline $...$: only accept short spans that are clearly mathematics, so a
  // stray dollar sign in prose can never swallow a whole paragraph.
  for (const m of markdown.matchAll(/(?<![\\$])\$([^$\n]{3,160})\$(?!\d)/g)) {
    const t = cleanEquation(m[1]!);
    if (t.length <= 60) keep(t);
  }

  // PDF converters often flatten displayed equations into an image plus an HTML
  // alt-text block; treat each block as one displayed equation.
  for (const block of markdown.matchAll(PICTURE_TEXT)) {
    keep(cleanEquation(block[1]!.replace(/<br\s*\/?>/gi, ' ')));
  }

  return [...new Set(out)].slice(0, max);
}

/** First n real sentences, markdown noise removed. */
export function firstSentences(text: string, n: number, maxLen = 200): string[] {
  const clean = text
    .replace(/$$[\s\S]*?$$\n?/g, ' ')
    .replace(/\$[^$\n]+\$/g, ' ')
    .replace(/[#>*_`|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 25)
    .filter((s) => !BOILERPLATE.test(s))
    .slice(0, n)
    .map((s) => MAX_LEN(s, maxLen));
}

const EQUATION_VOICEOVERS = [
  'Here is the expression the paper uses. Keep every symbol in mind; we will refer back to it.',
  'This is the formula as printed in the paper, unchanged. Watch how its pieces fit together.',
  'The paper states this directly, so we reproduce it exactly rather than paraphrasing it.',
  'Another expression from the paper, kept verbatim so you can match it against the text.',
];

function sentence(text: string, fallback: string, max = 260): string {
  const s = text.trim().replace(/\s+/g, ' ');
  if (s.length < 8) return fallback;
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`;
}

export function offlineScript(input: {
  markdown: string;
  title: string;
  assets: Asset[];
  paperRef?: string;
}): VideoSpec {
  const sections = splitSections(input.markdown);
  const h1 = /^#\s+(.+)$/m.exec(input.markdown)?.[1]?.trim();
  const paperTitle = input.title || h1 || sections[0]?.heading || 'Untitled paper';

  const scenes: Scene[] = [
    {
      kind: 'title',
      heading: MAX_LEN(paperTitle, 90),
      sub: sections[0] ? MAX_LEN(sections[0].heading, 140) : undefined,
      voiceover: sentence(
        `Let us walk through ${paperTitle}, section by section, and see what it actually says.`,
        'Let us walk through this paper section by section.',
      ),
    },
  ];

  const usable = sections.filter((s) => s.text.length > 60).slice(0, 7);
  const equations = extractEquations(input.markdown);
  const assets = input.assets.slice(0, 6);

  usable.forEach((section, i) => {
    const bullets = firstSentences(section.text, 2, 90);
    if (bullets.length) {
      scenes.push({
        kind: 'point',
        heading: MAX_LEN(section.heading, 80),
        bullets: bullets.slice(0, 4),
        voiceover: sentence(
          firstSentences(section.text, 1, 260)[0] ?? '',
          `In this section, the paper discusses ${section.heading.toLowerCase()}.`,
        ),
      });
    }

    if (equations[i]) {
      scenes.push({
        kind: 'equation',
        heading: MAX_LEN(section.heading, 80),
        steps: [{ tex: equations[i]!, highlight: [], note: 'As printed in the paper.' }],
        voiceover: EQUATION_VOICEOVERS[i % EQUATION_VOICEOVERS.length]!,
      });
    }

    const asset = assets[i];
    if (asset) {
      scenes.push({
        kind: 'figure',
        assetId: asset.id,
        caption: MAX_LEN(`Figure from page ${asset.page} of the paper.`, 140),
        voiceover: sentence(
          `On page ${asset.page}, the paper shows a figure that illustrates ${section.heading.toLowerCase()}.`,
          `The paper illustrates this on page ${asset.page}.`,
        ),
      });
    }
  });

  const takeaways = usable
    .slice(0, 3)
    .map((s) => firstSentences(s.text, 1, 90)[0])
    .filter((s): s is string => Boolean(s));

  scenes.push({
    kind: 'summary',
    heading: 'What to remember',
    bullets: (takeaways.length >= 2 ? takeaways : ['Read the paper itself for full detail.']).slice(0, 5),
    voiceover: sentence(
      `To summarise: ${takeaways.join(' ')}`,
      'To summarise, read the paper itself for the full detail behind these ideas.',
    ),
  });

  // Guarantee a watchable minimum even for thin documents: pad with points
  // built from the paper's own sentences.
  const cleanFull = input.markdown.replace(/[#>*_`|]/g, '').replace(/\s+/g, ' ').trim();
  const padSentences = firstSentences(cleanFull, 6, 90);
  for (let p = 0; scenes.length < 3 && p < padSentences.length; p++) {
    scenes.push({
      kind: 'point',
      heading: 'From the paper',
      bullets: [padSentences[p]!],
      voiceover: sentence(padSentences[p]!, 'The paper states this directly, so we keep it exactly as written.'),
    });
  }

  if (scenes.length < 3) {
    throw new Error('could not build even a minimal storyboard from this paper');
  }

  return VideoSpecSchema.parse({
    title: MAX_LEN(paperTitle, 90),
    paperTitle: MAX_LEN(paperTitle, 200),
    paperRef: input.paperRef,
    field: 'other',
    palette: 'blue',
    scenes,
    sources: assets.map((a) => ({ assetId: a.id, path: a.path })),
    glossary: [],
  });
}
