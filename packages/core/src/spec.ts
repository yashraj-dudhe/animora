import type { Asset, Scene, VideoSpec, GlossaryTerm } from './schema/video.js';
import { VideoSpecSchema } from './schema/video.js';
import type { SectionScenes } from './prompts/storyboard.js';
import type { Outline } from './prompts/outline.js';

function dedupeGlossary(all: GlossaryTerm[]): GlossaryTerm[] {
  const seen = new Set<string>();
  const out: GlossaryTerm[] = [];
  for (const g of all) {
    const key = g.term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(g);
    if (out.length === 12) break;
  }
  return out;
}

/** Combine the outline, per-section scene lists and asset manifest into a VideoSpec. */
export function assembleSpec(input: {
  outline: Outline;
  sections: SectionScenes[];
  paperTitle: string;
  paperRef?: string;
  assets: Asset[];
}): VideoSpec {
  const scenes: Scene[] = [
    {
      kind: 'title',
      heading: input.outline.title,
      sub: input.outline.tldr,
      voiceover: input.outline.tldr,
    },
    ...input.sections.flatMap((s) => s.scenes),
  ];

  if (scenes[scenes.length - 1]?.kind !== 'summary') {
    scenes.push({
      kind: 'summary',
      heading: 'What to remember',
      bullets: input.outline.sections.slice(0, 3).map((s) => s.claim),
      voiceover: `Three ideas to carry away: ${input.outline.sections
        .slice(0, 3)
        .map((s) => s.claim)
        .join(' ')}`.slice(0, 260),
    });
  }

  return VideoSpecSchema.parse({
    title: input.outline.title,
    paperTitle: input.paperTitle,
    paperRef: input.paperRef,
    field: input.outline.field,
    palette: 'blue',
    scenes,
    sources: input.assets.map((a) => ({ assetId: a.id, path: a.path })),
    glossary: dedupeGlossary([
      ...input.outline.glossary,
      ...input.sections.flatMap((s) => s.glossaryAdditions as GlossaryTerm[]),
    ]),
  });
}
