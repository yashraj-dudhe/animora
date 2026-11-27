import { z } from 'zod';
import { generateJson, llmConfig } from '../llm.js';
import type { Asset } from '../schema/video.js';
import type { Outline } from './outline.js';

const VoiceoversSchema = z.object({
  voiceovers: z.array(z.object({ index: z.number().int(), text: z.string().min(8).max(260) })),
});

/**
 * Spoken narration for scenes that were storyboarded without voiceover
 * (used when the storyboard model returns visuals only).
 */
export const VOICEOVER_PROMPT = (ctx: {
  outline: Outline;
  scenes: unknown[];
  sourceText: string;
  assets: Asset[];
}) => `Write the spoken narration for each scene of this explainer video.

Video thesis: ${ctx.outline.tldr}

Scenes:
${JSON.stringify(ctx.scenes)}

Supporting paper text (for accurate references only):
"""${ctx.sourceText.slice(0, 8000)}"""

For each scene return {"index": i, "text": ...}. Requirements:
- 8 to 260 characters; one to three sentences; spoken register ("we", "notice", "here's the trick").
- Describe what is on screen WHILE it is on screen; never reference later scenes as if visible.
- No bullet syntax, no markdown, no "as you can see", no undefined jargon.
- End with a small forward hook unless it is the final scene.
Return only JSON.`;

export async function writeVoiceovers(ctx: {
  outline: Outline;
  scenes: unknown[];
  sourceText: string;
  assets: Asset[];
}): Promise<{ index: number; text: string }[]> {
  const res = await generateJson(VOICEOVER_PROMPT(ctx), VoiceoversSchema, llmConfig().mini);
  return res.voiceovers;
}
