import { describe, expect, it } from 'vitest';
import { checkDuration, filterValidScenes, squash, validateSpec } from './validate.js';
import type { Asset, VideoSpec } from './schema/video.js';

const assets: Asset[] = [
  { id: 'fig-01', path: 'x.png', page: 1, width: 800, height: 600 },
];

const spec: VideoSpec = {
  title: 'T',
  paperTitle: 'P',
  field: 'AI-ML',
  palette: 'blue',
  sources: [{ assetId: 'fig-01', path: 'x.png' }],
  glossary: [],
  scenes: [
    { kind: 'title', heading: 'Attention', voiceover: 'A short introduction to the attention mechanism.' },
    {
      kind: 'equation',
      steps: [{ tex: 'E = mc^2', highlight: [] }, { tex: '\\text{softmax}(x_i) = \\frac{e^{x_i}}{\\sum_j e^{x_j}}', highlight: [] }],
      voiceover: 'The paper writes two equations that we will now look at on screen together.',
    },
    { kind: 'point', heading: 'Why', bullets: ['parallel'], voiceover: 'It is parallel, and that matters.' },
  ],
};

const ctx = { assets, sourceText: 'We show that E = mc^2 holds. The softmax is defined as\n\\text{softmax}(x_i) = \\frac{e^{x_i}}{\\sum_j e^{x_j}} here.' };

describe('squash', () => {
  it('ignores case, whitespace and escaping backslashes', () => {
    expect(squash('  E   =  m c ^ 2 ')).toBe(squash('e=mc^2'));
  });

  it('unwraps \\text{...} wrappers', () => {
    expect(squash('\\text{softmax}(x)')).toBe('softmax(x)');
  });
});

describe('validateSpec', () => {
  it('accepts a grounded spec', () => {
    expect(validateSpec(spec, ctx).ok).toBe(true);
  });

  it('rejects a fabricated equation', () => {
    const bad = {
      ...spec,
      scenes: [
        spec.scenes[0]!,
        { kind: 'equation', steps: [{ tex: '\\frac{a}{b}', highlight: [] }], voiceover: 'a fabricated formula appears here' },
        spec.scenes[2]!,
      ],
    };
    const r = validateSpec(bad, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toContain('not found in source');
  });

  it('rejects an unknown figure asset', () => {
    const bad = {
      ...spec,
      scenes: [
        spec.scenes[0]!,
        { kind: 'figure', assetId: 'fig-99', caption: 'c', voiceover: 'a figure that does not exist' },
        spec.scenes[2]!,
      ],
    };
    expect(validateSpec(bad, ctx).ok).toBe(false);
  });

  it('rejects a highlight that is not in the tex', () => {
    const bad = {
      ...spec,
      scenes: [
        spec.scenes[0]!,
        { kind: 'equation', steps: [{ tex: 'E = mc^2', highlight: ['nope'] }], voiceover: 'highlighting something absent' },
        spec.scenes[2]!,
      ],
    };
    const r = validateSpec(bad, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toContain('highlight');
  });

  it('reports schema violations with a path', () => {
    const r = validateSpec({ title: 'x' }, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toContain('paperTitle');
  });
});

describe('filterValidScenes', () => {
  it('drops only the ungrounded scenes', () => {
    const dirty: VideoSpec = {
      ...spec,
      scenes: [
        spec.scenes[0]!,
        { kind: 'equation', steps: [{ tex: '\\totally\\made{up}', highlight: [] }], voiceover: 'invented maths goes here' },
        spec.scenes[2]!,
      ],
    };
    const kept = filterValidScenes(dirty, ctx);
    expect(kept.scenes.map((s) => s.kind)).toEqual(['title', 'point']);
  });
});

describe('checkDuration', () => {
  it('flags a spec whose narration is too long', () => {
    const long: VideoSpec = {
      ...spec,
      scenes: Array.from({ length: 20 }, () => ({
        kind: 'point' as const,
        heading: 'h',
        bullets: ['b'],
        voiceover: 'word '.repeat(250),
      })),
    };
    expect(checkDuration(long).ok).toBe(false);
  });
});
