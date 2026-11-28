import type { Asset, Scene, VideoSpec, GlossaryTerm } from './schema/video';
import { VideoSpecSchema } from './schema/video';
import { MAX_LEN } from './offline';
import type { SectionScenes } from './prompts/storyboard';
import type { Outline } from './prompts/outline';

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

/** Last-line defence: enforce every length limit the schema imposes. */
function normalizeScene(scene: Scene): Scene {
  const v = (s: string) => {
    const clean = s.replace(/\s+/g, ' ').trim();
    if (!clean) return 'The paper states this directly, so we keep it exactly as written.';
    return clean.length <= 260 ? clean : MAX_LEN(clean, 260);
  };
  switch (scene.kind) {
    case 'title':
      return { ...scene, heading: MAX_LEN(scene.heading, 90), sub: scene.sub ? MAX_LEN(scene.sub, 140) : undefined, voiceover: v(scene.voiceover) };
    case 'point':
      return { ...scene, heading: MAX_LEN(scene.heading, 80), bullets: scene.bullets.slice(0, 4).map((b) => MAX_LEN(b, 200)), voiceover: v(scene.voiceover) };
    case 'summary':
      return { ...scene, heading: MAX_LEN(scene.heading, 80), bullets: scene.bullets.slice(0, 5).map((b) => MAX_LEN(b, 200)), voiceover: v(scene.voiceover) };
    case 'equation':
      return {
        ...scene,
        heading: scene.heading ? MAX_LEN(scene.heading, 80) : undefined,
        steps: scene.steps.slice(0, 10).map((st) => ({ ...st, note: st.note ? MAX_LEN(st.note, 90) : undefined })),
        voiceover: v(scene.voiceover),
      };
    case 'figure':
      return { ...scene, caption: MAX_LEN(scene.caption, 140), voiceover: v(scene.voiceover) };
    case 'chart':
      return { ...scene, caption: MAX_LEN(scene.caption, 140), voiceover: v(scene.voiceover) };
  }
}

export function normalizeSpec(spec: VideoSpec): VideoSpec {
  return {
    ...spec,
    title: MAX_LEN(spec.title, 90),
    paperTitle: MAX_LEN(spec.paperTitle, 200),
    field: MAX_LEN(spec.field, 40),
    scenes: spec.scenes.slice(0, 60).map(normalizeScene),
  };
}

/** Combine the outline, per-section scene lists and asset manifest into a VideoSpec. */
export function assembleSpec(input: {
  outline: Outline;
  sections: SectionScenes[];
  paperTitle: string;
  paperRef?: string;
  assets: Asset[];
}): VideoSpec {
  const flat = input.sections.flatMap((s) => s.scenes);
  let firstContent = 0;
  while (firstContent < flat.length && flat[firstContent]!.kind === 'title') firstContent += 1;
  // Our own title scene replaces any the model opened its sections with.
  const modelScenes = flat.slice(firstContent);

  const all: Scene[] = [
    {
      kind: 'title',
      heading: input.outline.title,
      sub: input.outline.tldr,
      voiceover: input.outline.tldr,
    },
    ...modelScenes,
  ];

  // Hard ceiling on total scenes (schema max is 60). Keep the title and as many
  // section scenes as fit; the closing summary is appended below regardless.
  const capped = all.slice(0, 60);

  const scenes = capped;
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

  return VideoSpecSchema.parse(
    normalizeSpec({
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
    }),
  );
}
