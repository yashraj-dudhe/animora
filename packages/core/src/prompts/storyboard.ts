import { z } from 'zod';
import { generateJson, llmConfig } from '../llm';
import { SceneSchema } from '../schema/video';
import { MAX_LEN } from '../offline';
import { usableEquation } from '../tex';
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
${ctx.assets.map((a) => `- ${a.id} (page ${a.page}, ${a.width}x${a.height}${a.caption ? `): ${a.caption}` : ')'}`).join('\n') || '- none'}

Return {"scenes": [...], "glossaryAdditions": [...]} where each scene is one of:
- {"kind":"title","heading":str,"sub":str?,"voiceover":str}
- {"kind":"point","heading":str,"bullets":[str<=200, 1..4],"voiceover":str}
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
5. Prefer 3 to 5 scenes for this section and NEVER return more than 8 (the
   schema hard-rejects anything larger). One idea each. Order: setup, mechanism, implication.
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
  // The loose schema keeps grammar mode happy; clamping happens in `post`.
  const LooseSchema = z.object({
    scenes: z.array(z.record(z.string(), z.unknown())).max(60),
    glossaryAdditions: z.array(GlossaryAdditionSchema).max(10),
  });

  const raw = await generateJson(
    STORYBOARD_PROMPT(ctx),
    LooseSchema,
    llmConfig().model,
    sanitizeSectionScenes,
  );
  return SectionScenesSchema.parse(raw);
}

const KINDS = new Set(['title', 'point', 'equation', 'figure', 'chart', 'summary']);

/**
 * Models routinely ignore "at most 8 scenes" and emit 20+. Rather than discard
 * the whole section, clamp to the schema limits and keep the first scenes.
 */
function sanitizeSectionScenes(parsed: unknown): unknown {
  const obj = (parsed ?? {}) as { scenes?: unknown[]; glossaryAdditions?: unknown };
  const scenes = (Array.isArray(obj.scenes) ? obj.scenes : [])
    .filter((s): s is Record<string, unknown> => typeof s === 'object' && s !== null)
    .filter((s) => KINDS.has(String(s.kind)))
    .slice(0, 8)
    .map((s): Record<string, unknown> | null => {
      const kind = String(s.kind);
      if (kind === 'title') {
        return { ...s, heading: MAX_LEN(String(s.heading ?? 'Untitled'), 90), sub: s.sub ? MAX_LEN(String(s.sub), 140) : undefined, voiceover: voiceover(String(s.voiceover ?? '')) };
      }
      if (kind === 'point') {
        const bullets = (Array.isArray(s.bullets) ? s.bullets : []).slice(0, 4).map((b) => MAX_LEN(String(b), 200));
        return { ...s, heading: MAX_LEN(String(s.heading ?? ''), 80), bullets, voiceover: voiceover(String(s.voiceover ?? '')) };
      }
      if (kind === 'summary') {
        const bullets = (Array.isArray(s.bullets) ? s.bullets : []).slice(0, 5).map((b) => MAX_LEN(String(b), 200));
        return { ...s, heading: MAX_LEN(String(s.heading ?? ''), 80), bullets, voiceover: voiceover(String(s.voiceover ?? '')) };
      }
      if (kind === 'equation') {
        const steps: { tex: string; highlight: string[]; note?: string }[] = [];
        for (const st of (Array.isArray(s.steps) ? s.steps : []).slice(0, 10)) {
          const tex = String(st?.tex ?? '');
          // Table fragments and bare numbers survive extraction; drawing them
          // teaches nothing and KaTeX often cannot parse them anyway.
          if (!usableEquation(tex)) continue;
          if (steps[steps.length - 1]?.tex === tex) continue;
          steps.push({
            tex,
            highlight: Array.isArray(st?.highlight) ? st.highlight.map((h: unknown) => String(h)).slice(0, 4) : [],
            note: st?.note ? MAX_LEN(String(st.note), 90) : undefined,
          });
        }
        if (!steps.length) return null;
        return { ...s, heading: s.heading ? MAX_LEN(String(s.heading), 80) : undefined, steps, voiceover: voiceover(String(s.voiceover ?? '')) };
      }
      if (kind === 'figure') {
        return { ...s, caption: MAX_LEN(String(s.caption ?? ''), 140), voiceover: voiceover(String(s.voiceover ?? '')) };
      }
      return { ...s, caption: MAX_LEN(String(s.caption ?? ''), 140), voiceover: voiceover(String(s.voiceover ?? '')) };
    })
    .filter((s): s is Record<string, unknown> => s !== null && String(s.voiceover ?? '').length >= 8);

  const additions = (Array.isArray(obj.glossaryAdditions) ? obj.glossaryAdditions : []).slice(0, 3);
  return { scenes, glossaryAdditions: additions };
}

function voiceover(s: string): string {
  const clean = s.replace(/\s+/g, ' ').trim();
  if (!clean) return 'The paper states this directly, so we keep it exactly as written.';
  return clean.length <= 260 ? clean : MAX_LEN(clean, 260);
}
