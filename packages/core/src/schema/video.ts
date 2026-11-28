import { z } from 'zod';

/**
 * The scene DSL: the single contract between the LLM / script writer and the
 * Remotion renderer. Everything downstream of this file is mechanical.
 */

export const EquationStepSchema = z.object({
  /** LaTeX snippet. MUST be copied verbatim from the extracted paper text (see validate.ts). */
  tex: z.string().min(1),
  /** Literal substrings of `tex` to highlight on screen. */
  highlight: z.array(z.string()).default([]),
  /** Small annotation line shown under the equation. */
  note: z.string().max(90).optional(),
});

export const ChartSeriesSchema = z.object({
  label: z.string().max(40),
  points: z.array(z.tuple([z.number(), z.number()])).min(2).max(60),
});

export const ChartSchema = z.object({
  kind: z.enum(['line', 'bar']),
  xLabel: z.string().max(40),
  yLabel: z.string().max(40),
  series: z.array(ChartSeriesSchema).min(1).max(4),
  yMin: z.number().optional(),
  yMax: z.number().optional(),
});

/** Spoken narration for one scene: roughly one to three sentences. */
export const Voiceover = z.string().min(8).max(260);

export const SceneSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('title'),
    heading: z.string().min(1).max(90),
    sub: z.string().max(140).optional(),
    voiceover: Voiceover,
  }),
  z.object({
    kind: z.literal('point'),
    heading: z.string().min(1).max(80),
    bullets: z.array(z.string().min(1).max(200)).min(1).max(4),
    voiceover: Voiceover,
  }),
  z.object({
    kind: z.literal('equation'),
    heading: z.string().max(80).optional(),
    steps: z.array(EquationStepSchema).min(1).max(10),
    voiceover: Voiceover,
  }),
  z.object({
    kind: z.literal('figure'),
    /** Must reference an entry in VideoSpec.sources[].assetId. */
    assetId: z.string().min(1),
    caption: z.string().min(1).max(140),
    /** Optional slow-zoom target: [x, y, width, height] in 0..1 image coordinates. */
    zoomFrom: z.tuple([z.number().min(0), z.number().min(0), z.number().min(0), z.number().min(0)])
      .optional(),
    voiceover: Voiceover,
  }),
  z.object({
    kind: z.literal('chart'),
    chart: ChartSchema,
    caption: z.string().min(1).max(140),
    voiceover: Voiceover,
  }),
  z.object({
    kind: z.literal('summary'),
    heading: z.string().min(1).max(80),
    bullets: z.array(z.string().min(1).max(200)).min(2).max(5),
    voiceover: Voiceover,
  }),
]);

export const GlossaryTermSchema = z.object({
  term: z.string().min(1).max(40),
  def: z.string().min(1).max(140),
});

export const VideoSpecSchema = z.object({
  title: z.string().min(1).max(90),
  paperTitle: z.string().min(1).max(200),
  paperRef: z.string().max(200).optional(),
  field: z.string().min(1).max(40),
  palette: z.enum(['blue', 'green', 'amber', 'mono']).default('blue'),
  scenes: z.array(SceneSchema).min(3).max(60),
  sources: z
    .array(z.object({ assetId: z.string().min(1), path: z.string().min(1) }))
    .default([]),
  glossary: z.array(GlossaryTermSchema).max(12).default([]),
});

export type EquationStep = z.infer<typeof EquationStepSchema>;
export type ChartSpec = z.infer<typeof ChartSchema>;
export type Scene = z.infer<typeof SceneSchema>;
export type SceneKind = Scene['kind'];
export type VideoSpec = z.infer<typeof VideoSpecSchema>;
export type GlossaryTerm = z.infer<typeof GlossaryTermSchema>;

/** A figure asset extracted from the paper by scripts/extract_pdf.py or the arXiv source. */
export type Asset = {
  id: string;
  path: string;
  page: number;
  width: number;
  height: number;
  /** What the figure shows, from its LaTeX caption. Lets the model judge relevance. */
  caption?: string;
};
