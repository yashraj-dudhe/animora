import { describe, expect, it } from 'vitest';
import { assembleSpec } from './spec.js';
import type { Outline } from './prompts/outline.js';
import type { SectionScenes } from './prompts/storyboard.js';
import type { Asset, GlossaryTerm } from './schema/video.js';

const outline: Outline = {
  title: 'Why widgets matter',
  field: 'physics',
  tldr: 'Widgets turn heat into motion, and a new design does it remarkably well.',
  sections: [
    { heading: 'Introduction', claim: 'Widgets convert heat into motion.', keyTerms: ['widget'] },
    { heading: 'Results', claim: 'Ninety-one percent efficiency was reached.', keyTerms: ['efficiency'] },
  ],
  glossary: [{ term: 'widget', def: 'A small heat engine.' }],
};

const sectionScenes: SectionScenes[] = [
  {
    scenes: [
      {
        kind: 'point',
        heading: 'Introduction',
        bullets: ['Widgets convert heat into motion.'],
        voiceover: 'Widgets are small machines that turn heat into useful motion.',
      },
    ],
    glossaryAdditions: [{ term: 'efficiency', def: 'Output work divided by input heat.' }],
  },
  {
    scenes: [
      {
        kind: 'equation',
        steps: [{ tex: 'E = mc^2', highlight: [] }],
        voiceover: 'The paper quotes this relation, so we show it exactly as printed.',
      },
    ],
    glossaryAdditions: [],
  },
];

const assets: Asset[] = [{ id: 'fig-01', path: 'f.png', page: 1, width: 100, height: 100 }];

describe('assembleSpec', () => {
  it('prepends a title scene built from the outline', () => {
    const spec = assembleSpec({
      outline,
      sections: sectionScenes,
      paperTitle: 'A Study of Widgets',
      assets,
    });
    expect(spec.scenes[0]).toMatchObject({ kind: 'title', heading: 'Why widgets matter' });
    expect(spec.title).toBe('Why widgets matter');
  });

  it('appends a summary scene carrying the section claims', () => {
    const spec = assembleSpec({ outline, sections: sectionScenes, paperTitle: 'P', assets });
    const last = spec.scenes[spec.scenes.length - 1]!;
    expect(last.kind).toBe('summary');
    if (last.kind === 'summary') expect(last.bullets).toContain('Widgets convert heat into motion.');
  });

  it('does not duplicate a summary the model already produced', () => {
    const withSummary: SectionScenes[] = [
      ...sectionScenes,
      {
        scenes: [
          {
            kind: 'summary',
            heading: 'Model summary',
            bullets: ['a', 'b'],
            voiceover: 'The model wrote its own ending for this paper section.',
          },
        ],
        glossaryAdditions: [],
      },
    ];
    const spec = assembleSpec({ outline, sections: withSummary, paperTitle: 'P', assets });
    expect(spec.scenes.filter((s) => s.kind === 'summary')).toHaveLength(1);
  });

  it('merges glossaries without duplicates, capped at 12', () => {
    const dupes: SectionScenes[] = Array.from({ length: 20 }, (_, i) => ({
      scenes: sectionScenes[0]!.scenes,
      glossaryAdditions: [{ term: 'widget', def: `def ${i}` }],
    }));
    const spec = assembleSpec({ outline, sections: dupes, paperTitle: 'P', assets });
    const terms = spec.glossary.map((g: GlossaryTerm) => g.term.toLowerCase());
    expect(new Set(terms).size).toBe(terms.length);
    expect(spec.glossary.length).toBeLessThanOrEqual(12);
  });

  it('records the source figure paths', () => {
    const spec = assembleSpec({ outline, sections: sectionScenes, paperTitle: 'P', assets });
    expect(spec.sources).toEqual([{ assetId: 'fig-01', path: 'f.png' }]);
  });
});
