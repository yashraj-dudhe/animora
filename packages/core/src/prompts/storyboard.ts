import { z } from 'zod';
import { generateJson, llmConfig } from '../llm';
import { SceneSchema } from '../schema/video';
import type { Asset, GlossaryTerm } from '../schema/video';
import type { Outline } from '../prompts/outline';

/** Accepts "{term: def}" objects OR "term: def" strings from looser models. */
const GlossaryAdditionSchema = z
  .union([z.object({ term: z.string().min(1).max(40), def: z.string().min(1).max(140) }), z.string().min(1).max(180)])
  .transform((value): { term: string; def: string } => {
    if (typeof value !== 'string') return value;
    const parts = value.split(/:\s+|\s+[—–-]\s+/);
    return parts.length >= 2
      ? { term: parts[0]!.trim().slice(0, 40), def: parts.slice(1).join(': ').trim().slice(0, 140) }
      : { term: value.trim().slice(0, 40), def: value.trim().slice(0, 140) };
  });

const SectionScenesSchema = z.object({
  scenes: z.array(SceneSchema).min(1).max(8),
  glossaryAdditions: z.array(GlossaryAdditionSchema).max(3),
});
export type SectionScenes = z.infer<typeof SectionScenesSchema>;

export const STORYBOARD_PROMPT = (ctx: {
  paperTitle: string;
  outline: Outline;
  glossary: GlossaryTerm[];
  sectionHeading: string;
  sectionClaim: string;
  sourceText: string;
  assets: Asset[];
}) => `You are storyboarding ONE section of a research-paper explainer video.

Audience: a smart 16-year-old who has never seen this paper. Never talk down, never skip steps.
House style is 3Blue1Brown: ideas build visually, one idea per scene, narration is spoken and warm.

Paper title: ${ctx.paperTitle}
Video title: ${ctx.outline.title}
Video thesis (${ctx.outline.tldr})

Glossary already agreed (reuse these exact terms, do not introduce others lightly):
${ctx.glossary.map((g) => `- ${g.term}: ${g.def}`).join('\n') || '- (none yet)'}

THIS SECTION: ${ctx.sectionHeading}
What the viewer must remember from it: ${ctx.sectionClaim}

Source text for this section (the ONLY place you may copy maths and claims from):
"""${ctx.sourceText.slice(0, 9000)}"""

Figures available (use ONLY these assetIds; if none fit, do not use a figure scene):
${ctx.assets.map((a) => `- ${a.id} (page ${a.page}, ${a.width}x${a.height})`).join('\n') || '- none'}

Return {"scenes": [...], "glossaryAdditions": [...]} where each scene is one of:
- {"kind":"title","heading":str,"sub":str?,"voiceover":str}
- {"kind":"point","heading":str,"bullets":[str<=90, 1..4],"voiceover":str}
- {"kind":"equation","heading":str?,"steps":[{"tex":str,"highlight":[str],"note":str?}] (1..10),"voiceover":str}
- {"kind":"figure","assetId":str,"caption":str<=140,"zoomFrom":[x,y,w,h]?,"voiceover":str}
- {"kind":"chart","chart":{...},"caption":str,"voiceover":str}
- {"kind":"summary","heading":str,"bullets":[str,2..5],"voiceover":str}

HARD RULES (validation will reject violations):
1. Every equation step "tex" MUST be copied VERBATIM from the source text above — same symbols,
   same order, same LaTeX. Do not reformat, do not simplify, do not translate.
2. Every "highlight" entry MUST be an exact substring of that step's "tex".
3. A figure scene may only use an assetId from the list above.
4. "voiceover" is what is SPOKEN: 8-260 chars, one to three sentences, no bullet syntax,
   no "as you can see". It must describe what the viewer sees while seeing it.
5. Prefer 2 to 5 scenes for this section. One idea each. Order: setup, mechanism, implication.
6. Use a chart scene only if this section reports numeric results that are actually in the source.`;

export async function storyboardSection(ctx: {
  paperTitle: string;
  outline: Outline;
  glossary: GlossaryTerm[];
  sectionHeading: string;
  sectionClaim: string;
  sourceText: string;
  assets: Asset[];
}): Promise<SectionScenes> {
  return generateJson(STORYBOARD_PROMPT(ctx), SectionScenesSchema, llmConfig().model);
}
