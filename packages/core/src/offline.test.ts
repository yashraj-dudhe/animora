import { describe, expect, it } from 'vitest';
import {
  extractEquations,
  firstSentences,
  isEquationCandidate,
  offlineScript,
  splitSections,
  MAX_LEN,
} from './offline';
import { validateSpec } from './validate';
import type { Asset } from './schema/video';

const MD = `# A Study of Widgets

## Introduction

Widgets are small machines that convert heat into motion. They have been studied for decades, mostly in closed laboratories.

## Method

We measure the efficiency of each widget at three temperatures. The key relation is $$E = \\eta \\, k T$$ where eta is the coupling constant.

## Results

The best widget reached ninety one percent efficiency. This exceeds all previous records by a wide margin, according to our measurements.

# References

[1] Someone, 2020.
`;

const ASSETS: Asset[] = [
  { id: 'fig-01', path: 'fig-01.png', page: 2, width: 800, height: 600 },
];

describe('isEquationCandidate', () => {
  it('accepts real formulas', () => {
    expect(isEquationCandidate('\\mathrm{Attention}(Q, K, V) = \\frac{QK^T}{\\sqrt{d_k}}')).toBe(true);
    expect(isEquationCandidate('PE_{(pos,2i)} = sin(pos / 10000^{2i})')).toBe(true);
    expect(isEquationCandidate('O(n^2 d)')).toBe(true);
  });

  it('rejects prose that merely contains maths characters', () => {
    expect(isEquationCandidate(', the decoder then generates an output sequence $(y_1,...,y_m)$ of symbols one element at a time')).toBe(false);
    expect(isEquationCandidate('Additive attention computes the compatibility function using a feed-forward network')).toBe(false);
    expect(isEquationCandidate('While the linear transformations are the same across different positions, they use different parameters')).toBe(false);
  });
});

describe('MAX_LEN', () => {
  it('leaves short strings alone', () => {
    expect(MAX_LEN('short', 90)).toBe('short');
  });

  it('never cuts through a word', () => {
    const out = MAX_LEN('The transformer architecture relies entirely on attention mechanisms.', 30);
    expect(out.endsWith('…')).toBe(true);
    expect(out).not.toMatch(/…?mech$/);
    expect(out.startsWith('The transformer architecture')).toBe(true);
  });
});

describe('splitSections', () => {
  it('labels each block with its heading', () => {
    const out = splitSections(MD);
    expect(out.map((s) => s.heading)).toContain('Introduction');
    expect(out.find((s) => s.heading === 'Method')?.text).toContain('efficiency');
  });

  it('strips markdown emphasis from headings', () => {
    const out = splitSections('## **1 Introduction**\nbody text here');
    expect(out[0]?.heading).toBe('1 Introduction');
  });

  it('defaults the label when there is no heading', () => {
    expect(splitSections('just text')[0]?.heading).toBe('Introduction');
  });
});

describe('extractEquations', () => {
  it('returns display equations verbatim', () => {
    const eq = extractEquations(MD);
    expect(eq).toContain('E = \\eta \\, k T');
  });

  it('picks up inline math that looks like math', () => {
    const eq = extractEquations('We use $x^2 + y^2$ in the analysis.');
    expect(eq).toEqual(['x^2 + y^2']);
  });

  it('recovers equations the converter flattened into picture-text blocks', () => {
    const md = [
      'Text before.',
      '<!-- Start of picture text -->',
      'Attention( Q, K, V ) = softmax( QK T ) V (1)<br>√ dk<br>',
      '<!-- End of picture text -->',
    ].join('\n');
    const eq = extractEquations(md);
    expect(eq).toHaveLength(1);
    expect(eq[0]).toContain('Attention');
    expect(eq[0]).not.toContain('<br>');
  });

  it('ignores plain dollar amounts', () => {
    expect(extractEquations('It cost $5 and $10.')).toEqual([]);
  });

  it('never swallows a prose span between two stray dollar signs', () => {
    const md = 'The budget was $2 million. Later, costs rose to $3 million for the whole project.';
    expect(extractEquations(md)).toEqual([]);
  });
});

describe('firstSentences', () => {
  it('skips very short fragments', () => {
    expect(firstSentences('Hi. This one is long enough to count as a sentence.', 2)).toHaveLength(1);
  });

  it('skips document boilerplate such as copyright lines', () => {
    const md =
      'Provided proper attribution is provided, Google hereby grants permission to reproduce the tables and figures. ' +
      'Recurrent models dominate sequence transduction and they process one token at a time.';
    expect(firstSentences(md, 2)).toHaveLength(1);
  });

  it('strips inline math before splitting', () => {
    const out = firstSentences('Using $x^2$ we find the result holds exactly as predicted by theory.', 1);
    expect(out[0]).not.toContain('$');
  });
});

describe('offlineScript', () => {
  const spec = offlineScript({ markdown: MD, title: '', assets: ASSETS });

  it('produces a schema-valid spec', () => {
    expect(spec.scenes.length).toBeGreaterThanOrEqual(3);
    expect(spec.scenes[0]?.kind).toBe('title');
    expect(spec.scenes[spec.scenes.length - 1]?.kind).toBe('summary');
  });

  it('grounds every equation in the source text', () => {
    const r = validateSpec(spec, { assets: ASSETS, sourceText: MD });
    expect(r.ok).toBe(true);
  });

  it('references only figures that were actually extracted', () => {
    const ids = new Set(ASSETS.map((a) => a.id));
    for (const s of spec.scenes) {
      if (s.kind === 'figure') expect(ids.has(s.assetId)).toBe(true);
    }
  });

  it('keeps voiceovers inside the spoken-length bounds', () => {
    for (const s of spec.scenes) {
      expect(s.voiceover.length).toBeGreaterThanOrEqual(8);
      expect(s.voiceover.length).toBeLessThanOrEqual(260);
    }
  });

  it('names the paper when no title metadata exists', () => {
    expect(spec.paperTitle).toBe('A Study of Widgets');
  });

  it('throws when the document has nothing usable', () => {
    expect(() => offlineScript({ markdown: '# Empty', title: '', assets: [] })).toThrow();
  });
});
