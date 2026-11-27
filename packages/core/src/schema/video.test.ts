import { describe, expect, it } from 'vitest';
import { VideoSpecSchema } from './video.js';

const validSpec = {
  title: 'Attention Is All You Need, visually',
  paperTitle: 'Attention Is All You Need',
  field: 'AI-ML',
  scenes: [
    { kind: 'title', heading: 'Attention Is All You Need', voiceover: 'A paper that changed how machines read sentences.' },
    {
      kind: 'point',
      heading: 'The problem',
      bullets: ['Recurrence is sequential', 'Attention is parallel'],
      voiceover: 'Recurrent models read one word at a time. Attention reads them all at once.',
    },
    {
      kind: 'equation',
      steps: [{ tex: '\\text{Attention}(Q,K,V) = \\text{softmax}\\left(\\frac{QK^T}{\\sqrt{d_k}}\\right)V' }],
      voiceover: 'Attention scores every word against every other word, then mixes them.',
    },
    {
      kind: 'summary',
      heading: 'Takeaways',
      bullets: ['No recurrence', 'Scaled dot-product attention'],
      voiceover: 'Two ideas to remember: no recurrence, and scaled dot products.',
    },
  ],
};

describe('VideoSpecSchema', () => {
  it('accepts a well-formed spec', () => {
    expect(VideoSpecSchema.safeParse(validSpec).success).toBe(true);
  });

  it('rejects an empty scene list', () => {
    const r = VideoSpecSchema.safeParse({ ...validSpec, scenes: [] });
    expect(r.success).toBe(false);
  });

  it('rejects more than 4 bullet points on a point scene', () => {
    const bad = {
      ...validSpec,
      scenes: [{ kind: 'point', heading: 'x', bullets: ['a', 'b', 'c', 'd', 'e'], voiceover: 'long enough text' }],
    };
    expect(VideoSpecSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects a 300-character voiceover', () => {
    const bad = {
      ...validSpec,
      scenes: [
        { kind: 'point', heading: 'x', bullets: ['a'], voiceover: 'x'.repeat(300) },
        ...validSpec.scenes.slice(1),
      ],
    };
    expect(VideoSpecSchema.safeParse(bad).success).toBe(false);
  });

  it('requires a figure scene to name an assetId', () => {
    const bad = {
      ...validSpec,
      scenes: [{ kind: 'figure', caption: 'fig', voiceover: 'a caption for the figure' }, ...validSpec.scenes.slice(1)],
    };
    const r = VideoSpecSchema.safeParse(bad);
    expect(r.success).toBe(false);
  });
});
