import { z } from 'zod';
import { generateJson, llmConfig } from '../llm.js';
import { GlossaryTermSchema } from '../schema/video.js';

export const OutlineSchema = z.object({
  title: z.string().min(1).max(90),
  field: z.string().min(1).max(40),
  tldr: z.string().min(20).max(200),
  sections: z
    .array(
      z.object({
        heading: z.string().min(1).max(80),
        claim: z.string().min(20).max(160),
        keyTerms: z.array(z.string().min(1).max(30)).max(6),
      }),
    )
    .min(3)
    .max(10),
  glossary: z.array(GlossaryTermSchema).max(12),
});
export type Outline = z.infer<typeof OutlineSchema>;

export const OUTLINE_PROMPT = (ctx: {
  paperTitle: string;
  abstract: string;
  headings: string[];
  sample: string;
}) => `You are a science communicator turning a research paper into a short explainer video.

Paper title: ${ctx.paperTitle}

Abstract:
${ctx.abstract}

Section headings in the paper:
${ctx.headings.map((h) => `- ${h}`).join('\n')}

Sample of the body text:
${ctx.sample}

Produce a JSON object with:
- "title": a curiosity-driven video title (<= 90 chars), not the paper title verbatim
- "field": one of maths | physics | chemistry | biology | AI-ML | economics | other
- "tldr": ONE sentence, <= 200 chars, that makes a smart 16-year-old want to keep watching
- "sections": 3 to 10 entries, in the order they should appear in the video. Each has
  "heading" (<= 80 chars), "claim" (the ONE thing a viewer should remember from that section,
  <= 160 chars, concrete not vague), "keyTerms" (at most 6 symbols or terms introduced there)
- "glossary": at most 12 {term, def} pairs for the terms a viewer must know before anything
  else makes sense. Order them prerequisite-first.

Rules: concrete before abstract. Never invent results. If the paper is vague, say less.
Return only JSON matching the required schema.`;

export async function outlinePaper(ctx: {
  paperTitle: string;
  abstract: string;
  headings: string[];
  sample: string;
}): Promise<Outline> {
  return generateJson(OUTLINE_PROMPT(ctx), OutlineSchema, llmConfig().mini);
}
