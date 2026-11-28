# Animora — redefined.md

Date: 2026-11-28. Changes to the 2026-11-27 Animora plan.

**How to use this file.** Work through §2 first, then the roadmap in §13. A coding agent can take one roadmap phase at a time, with this file and the original plan as context.

**What this is based on.** Your written plan, not your code. You may already have fixed some of these, so check each against the repo before changing it.

**Evidence tags.** `[ran]` reproduced in a Linux sandbox on 2026-11-28 · `[docs]` checked against a linked source · `[read]` found by reading the plan · `[estimate]` my assumption, to be measured.

---

## 0. The ten changes that matter most

| # | Change | Why |
|---|---|---|
| 1 | Fix the blockers in §2 and move off `gpt-4o` / `gpt-4o-mini` before **14 January 2027** | Several steps cannot work as written, and those model snapshots are scheduled to shut down in 47 days |
| 2 | Read arXiv HTML or LaTeX first; PDF becomes the fallback | PDF extraction lost the equations in my test |
| 3 | The model refers to equations and figures by ID; it never retypes source maths | Replaces the substring check |
| 4 | Build each video from **beats** (one spoken sentence plus its visual actions) | Narration and animation stay in step by construction |
| 5 | Replace slide-like scenes with diagram primitives that persist and transform | This is most of the 3Blue1Brown feel |
| 6 | Replace `edge-tts` with a local voice (Kokoro), cached per sentence | Free to re-run, openly licensed |
| 7 | Hash every artifact and rebuild only what changed | Edits become fast and mostly cost nothing |
| 8 | Watch in the Remotion Player; export MP4 only on demand | No render wait to see a change |
| 9 | Show cost before spending, cap it, and log it | Users stop worrying about tokens |
| 10 | Build for one user group: people who read papers to understand them | Gives every feature decision a test |

---

## 1. Verdict on the current plan

| Area | Verdict | Action |
|---|---|---|
| TypeScript monorepo, Next.js, zod, Postgres, drizzle | **Keep** | Pin versions (see §2) |
| Remotion renderer | **Keep** | Do not rewrite in Manim. Add Manim later, only for rare hero clips |
| Typed scene DSL (model returns data, code draws) | **Keep, redesign** | §6 |
| Audio-driven timing | **Keep, finer grain** | Per beat, not per scene |
| Human review before render | **Keep, move earlier** | Review before TTS and before most of the spend |
| LLM record/replay fixtures | **Keep, extend** | A real content cache in production too |
| BullMQ + Redis worker | **Keep** | Only for ingest, generation and export |
| `pymupdf4llm` as primary extraction | **Change** | Fallback only (§4) |
| Outline → per-section storyboard → voiceover | **Change** | Paper Pack → lesson plan → beats (§5) |
| Substring equation grounding | **Delete** | Source registry (§9) |
| "Drop the scene if repair fails" | **Delete** | Flag it and show it to the user |
| `point` / `summary` bullet scenes | **Limit** | At most 1 scene in 5 may be text-only |
| `edge-tts`, VTT→SRT conversion (T4.2, T4.3) | **Delete** | §8 |
| KaTeX string splitting for highlights | **Delete** | MathJax SVG with tagged terms (§7) |
| Diagrams, layout checks, per-scene regeneration, cost control | **Add** | §7, §10, §11 |

---

## 2. P0: fix these first

### 2.1 Install and run blockers

| Task | Problem | Fix |
|---|---|---|
| T1.1 | `pymupdf4llm==0.0.99` does not exist on PyPI `[ran]` | Pin a real version after testing it |
| Plan §4, T5.7 | The npm package `@remotion/subtitles` does not exist `[ran]` | `@remotion/captions`, or a small caption component of your own |
| T0.2 | `create next-app@latest` now installs Next 16; your table says 15 `[ran]` | Pin `create-next-app@15`, or update the table |
| T2.1 | Current `zod-to-json-schema` wants zod 3.25 or 4; you pin 3.23 `[ran]` | Move to zod 3.25 |
| Plan §2, T2.x | `gpt-4o` and `gpt-4o-mini` snapshots shut down 14 Jan 2027; listed replacement is `gpt-6-luna` `[docs]` | Put model names in config; evaluate replacements now (§11) |
| T4.3 | `en-US AndrewMultilingualNeural` is rejected as an invalid voice; it needs a second hyphen `[ran]` | Moot once edge-tts is removed |
| T4.3 | edge-tts 6.1.9 lacks the `Sec-MS-GEC` token that current releases send, so expect refused requests. In 7.3.1 the CLI writes sentence-level SRT, not the word-level VTT you assume `[ran: source inspection; service not called]` | §8 |
| T0.1, T1.2 | `pnpm --filter` runs inside the package folder, so `scripts/extract_pdf.py` and `./storage` resolve wrongly, and web and worker can disagree `[read]` | Resolve all paths from the workspace root |
| T0.1 | `PY=python`, but packages are installed into `.venv`; nothing loads the root `.env` for each process `[read]` | `PY=.venv/Scripts/python.exe` (absolute); load env explicitly |
| T0.6 | No TypeScript runner or package export map for the worker is specified `[read]` | Add `tsx` and `exports` |

### 2.2 Logic bugs

| Task | Problem | Fix |
|---|---|---|
| T2.1 | The generated JSON schema leaves optional fields out of `required` and emits a tuple form for chart points and `zoomFrom` `[ran]`. Strict mode requires every field in `required` `[docs]`, so expect the request to be rejected | Use the schema in §6 (`nullable`, no tuples) |
| T5.3 | `useCurrentFrame()` is already relative inside `<Sequence>`, and `SceneSwitch` never passes `startFrame`. The step index becomes `NaN` (or negative) and reading the step crashes `[read, arithmetic ran]` | See code below |
| T5.3 | Splitting TeX on highlight strings produces invalid TeX fragments `[ran]` | Tagged terms (§7) |
| T5.1, T5.4 | `staticFile()` throws on absolute paths `[ran: source]`; files created after `bundle()` are also not in the bundle | Store relative paths; serve `storage/` over HTTP; pass `assetBaseUrl` |
| T1.5, T6.3 | Upload writes a file and enqueues, but never inserts the `videos` row `[read]` | Insert first, then enqueue |
| T0.6, T6.6 | Progress goes to BullMQ; the page polls Postgres `[read]` | `report()` writes to the row |
| T2.6 | Up to 10 sections × 8 scenes + 2 = 82 scenes, but the schema allows 40 `[read]` | Give each section a scene budget |
| T2.4, T2.5 | Storyboard schema requires `voiceover`, which a later step generates `[read]` | One step writes both (beats) |
| T3.1 | See §3 | Delete |
| T4.4, T6.7 | Audio is keyed by scene index, so delete or reorder misaligns it `[read]` | Key audio by content hash |
| T6.1, T6.7 | TTS runs before the user reviews the script `[read]` | Review first |
| T6.2 | Resume skips existing `spec` and `timeline`, so edited narration is never re-voiced `[read]` | Hash-based invalidation (§12) |
| T6.4, T6.6 | Render is allowed only when `ready`, so Retry and re-render are refused `[read]` | Separate generation state from export jobs |
| T6.5, T6.8 | Only upload is specified as authenticated; a `<video src>` cannot send your header `[read]` | Session cookie checked on every route |
| T7.1 | The ±5% duration assertion fails for normal input: 20 scenes of 35 words differ by 9.3% `[ran]` | Assert against the timeline formula itself |
| T2.2 | Cache key omits the schema, and caching is a record/replay mode only `[read]` | `artifactKey()` in §12 |
| Plan §2, §5, §10 | The plan's §10 has no Manim path, the promised `<Player>` preview has no task, and "≤4 scenes per concept" is not enforced `[read]` | Covered below |

The minimal equation-scene fix:

```tsx
const frame = useCurrentFrame();                 // 0 at the start of this <Sequence>
const { durationInFrames } = useVideoConfig();   // inside a Sequence: that sequence's length
```

---

## 3. Why the output would be poor even with the bugs fixed

I compiled a short LaTeX paper with two equations, a TikZ diagram, a results line and an appendix, then ran your extraction and equation check on it (PyMuPDF4LLM 0.0.17 and 2.2, same outcome). One synthetic paper is a small test, but the failures look structural. `[ran]`

| What happened | Effect on the video |
|---|---|
| Extracted markdown contained no `$$`; both equations came out scrambled | The model has no real TeX to copy |
| Your `squash` check rejected both **correct** equations | Equation scenes get repaired badly, then dropped. Expect mostly bullet slides |
| The same check accepts a lone `V`. It also strips commas, ignores case, and treats `x^{23}` like `x^{2}3` | Wrong maths can pass |
| `get_images()` found 0 images; the vector diagram was invisible to it | Most LaTeX-drawn figures are lost |

Found by reading the plan:

- Removing the References tail also removes appendices, where proofs and details live.
- The outline sees only title, abstract, introduction and headings, so it never reads the method or results before planning.
- Sections are storyboarded separately: no running example, no callbacks, and the result is a section-by-section summary instead of an explanation.
- Chart numbers, bullets and narration claims are never checked against the paper.
- The model chooses figures from ID, page and size only. It cannot know what they show.
- There is no diagram scene, no object that persists across scenes, and no equation transformation.
- Narration is written after the visuals and synced only at scene level.
- Nothing checks overlap, overflow, readability, pronunciation or loudness.

---

## 4. Ingestion: read the source, once

### 4.1 Order of preference

1. **arXiv HTML** (`arxiv.org/html/<id>`). Available for TeX submissions since December 2023, with imperfect conversion for some papers `[docs]`. LaTeXML output normally carries each formula's TeX in the maths element's `alttext`; confirm on your test papers.
2. **arXiv LaTeX source.** Your optional T1.6 moves into the core path. Follow `\input`, expand macros, compile TikZ figures to SVG.
3. **PDF.** Evaluate Docling (MIT) against PyMuPDF4LLM. PyMuPDF is AGPL or commercial `[ran, docs]`, which matters if you host this for others. A CPU benchmark published at docling.org has Docling at about 1.8 s/page without OCR against 0.7 for PyMuPDF4LLM `[docs]`.

For PDF equations you cannot recover reliably, **show a crop of the original** and highlight boxes on it. Never ask a model to retype it silently.

For figures, locate the caption and render the page region above or around it, which works for vector art. Send the caption and nearby referring text with each figure; add one vision call only for figures the lesson actually uses.

Map alphaXiv links to arXiv IDs. Keep to arXiv's limit of one request every 3 seconds, and do not store and re-serve e-prints from your server without permission `[docs]`.

### 4.2 The Paper Pack

Parse deterministically, then make **one** model call per paper version and reuse the result for every video, depth, voice and user.

```text
PaperPack  (key: arXivId + version + parserVersion)
  meta        title, authors, licence, field, paper type
  blocks[]    {id:"p:3.2.1", section, text}
  equations[] {id:"eq:1", tex, label, blockId, symbols[]}
  figures[]   {id:"fig:2", file, caption, referringBlocks[]}
  tables[]    {id:"tab:1", rows, caption}
  --- written by the one model call ---
  claims[]    {id, text, sources[]}
  concepts[]  {key, plainName, definition, prerequisiteOf[], colourSlot}
  symbols[]   {tex, spoken, meaning, definedIn}
  coreIdea    one sentence
  toyExample  smallest concrete case, as parameters your code can compute
```

Later calls receive only the block IDs they need, never the whole paper.

---

## 5. Lesson design: where "good video" is decided

Replace outline → storyboard → voiceover with **lesson plan → user approval → beats**.

**Default shape (about 5 minutes):**

1. **Hook:** a question or a surprising result.
2. **The old way and why it fails**, shown on the toy example.
3. **Intuition:** the idea with pictures and numbers, no formula yet.
4. **Earned equation:** each term appears because the picture demanded it.
5. **Why it works**, using the same example.
6. **Evidence:** one or two results that matter, from the paper's own numbers.
7. **Limits:** what it does not show.
8. **Recap:** return to the hook.

Adjust by paper type: *method* (above), *theorem* (statement → small case → proof idea → where each assumption is used), *experimental* (question → design → result → confounders), *survey* (map → axes → comparisons).

**Rules the planner must follow** (check them in code where possible):

- One core idea per video. Everything else supports it or is cut.
- One running example from start to finish. **Code computes its numbers.**
- List prerequisites; offer each as an optional short scene.
- No symbol on screen before it is introduced.
- Each scene states a `goal` in one sentence.
- Tag each scene `core`, `deeper` or `proof`. Once those scenes exist, the 2, 5 and 12 minute versions are filters, with no new model calls. Each `core` path must make sense on its own.

**Approval screen:** show the plan as 8–15 one-line goals with the intended visual and estimated cost. The user reorders, cuts or adds a note, then generates. This is the cheapest point to correct a bad video.

---

## 6. Scene format v2

`packages/core/src/schema/scene.ts`. Every field is required (`null` where empty) and there are no tuples or defaults. It passed my check of the strict-schema rules (object depth 4, limit 10) but was **not** sent to a live API. `[ran]`

```ts
import { z } from 'zod';

// Strict-output safe: every field required (.nullable() instead of .optional()),
// no .default(), no tuples, no length limits (those live in lint.ts).
const Equation = z.object({
  type: z.literal('equation'), id: z.string(),
  ref: z.string().nullable(),          // paper equation id, e.g. "eq:3". Code fetches the TeX.
  derivedTex: z.string().nullable(),   // only for worked or derived steps; shown as "derived"
  terms: z.array(z.object({ key: z.string(), match: z.string(), concept: z.string() })),
});
const Graph = z.object({
  type: z.literal('graph'), id: z.string(), direction: z.enum(['LR', 'TB']),
  nodes: z.array(z.object({ id: z.string(), label: z.string(), concept: z.string().nullable() })),
  edges: z.array(z.object({ id: z.string(), from: z.string(), to: z.string(), label: z.string().nullable() })),
});
const Plot = z.object({
  type: z.literal('plot'), id: z.string(), xLabel: z.string(), yLabel: z.string(),
  xMin: z.number(), xMax: z.number(),
  params: z.array(z.object({ name: z.string(), value: z.number() })),
  curves: z.array(z.object({ id: z.string(), label: z.string(), expr: z.string() })), // computed locally
});
const Matrix = z.object({
  type: z.literal('matrix'), id: z.string(), rowLabels: z.array(z.string()), colLabels: z.array(z.string()),
  exampleRef: z.string(),              // values come from a computed toy example, never from the LLM
});
const Figure = z.object({
  type: z.literal('figure'), id: z.string(), ref: z.string(),
  regions: z.array(z.object({ id: z.string(), label: z.string(),
    x: z.number(), y: z.number(), w: z.number(), h: z.number() })),
});
const Callout = z.object({ type: z.literal('callout'), id: z.string(), text: z.string() });

export const VisualSchema = z.discriminatedUnion('type', [Equation, Graph, Plot, Matrix, Figure, Callout]);

export const ActionSchema = z.object({
  do: z.enum(['show', 'hide', 'highlight', 'morph', 'trace', 'setParam', 'zoom']),
  target: z.string(),                  // "objectId" or "objectId/partId"
  to: z.string().nullable(),           // morph: new object id; trace: end node
  value: z.number().nullable(),        // setParam only
});

export const BeatSchema = z.object({
  id: z.string(),
  say: z.string(),                     // what the voice speaks
  caption: z.string().nullable(),      // on-screen text if it differs (symbols, not "d sub k")
  actions: z.array(ActionSchema),
  sources: z.array(z.string()),        // Paper Pack block ids backing this sentence
  pauseMs: z.number().int(),
});

export const SceneSchema = z.object({
  id: z.string(),
  goal: z.string(),                    // the one thing the viewer should get
  role: z.enum(['hook', 'problem', 'intuition', 'mechanism', 'evidence', 'limits', 'recap']),
  depth: z.enum(['core', 'deeper', 'proof']),   // drives the 2 / 5 / 12 minute cuts for free
  objects: z.array(VisualSchema),
  beats: z.array(BeatSchema),
});

export const SceneBatchSchema = z.object({ scenes: z.array(SceneSchema) });
export type Scene = z.infer<typeof SceneSchema>;
```

Generate the JSON schema with `zodToJsonSchema(SceneBatchSchema, { $refStrategy: 'none' })` and delete the top-level `$schema` key.

Zero-token checks, `packages/core/src/lint.ts` `[ran]`:

```ts
import type { Scene } from './scene';

export type Issue = { scene: string; beat?: string; code: string; msg: string };

/** Zero-token checks. `known` = block, equation, figure and example ids from the Paper Pack. */
export function lintScene(s: Scene, known: Set<string>): Issue[] {
  const out: Issue[] = [];
  const add = (code: string, msg: string, beat?: string) => out.push({ scene: s.id, beat, code, msg });
  const parts = new Set<string>();
  for (const o of s.objects) {
    if (parts.has(o.id)) add('dup-id', o.id);
    parts.add(o.id);
    if (o.type === 'graph') {
      const nodes = new Set(o.nodes.map((n) => n.id));
      for (const n of o.nodes) parts.add(`${o.id}/${n.id}`);
      for (const e of o.edges) {
        parts.add(`${o.id}/${e.id}`);
        if (!nodes.has(e.from) || !nodes.has(e.to)) add('bad-edge', e.id);
      }
      if (o.nodes.length > 9) add('crowded', `${o.nodes.length} nodes; split the diagram`);
    }
    if (o.type === 'equation') {
      for (const t of o.terms) parts.add(`${o.id}/${t.key}`);
      if ((o.ref === null) === (o.derivedTex === null)) add('eq-source', 'set exactly one of ref / derivedTex');
      if (o.ref && !known.has(o.ref)) add('unknown-ref', o.ref);
    }
    if (o.type === 'figure') {
      for (const r of o.regions) parts.add(`${o.id}/${r.id}`);
      if (!known.has(o.ref)) add('unknown-ref', o.ref);
    }
    if (o.type === 'plot') for (const c of o.curves) parts.add(`${o.id}/${c.id}`);
    if (o.type === 'matrix' && !known.has(o.exampleRef)) add('unknown-ref', o.exampleRef);
  }
  if (s.beats.length === 0) add('empty', 'scene has no beats');
  for (const b of s.beats) {
    const words = b.say.trim().split(/\s+/).length;
    if (words > 35) add('long-beat', `${words} words (max 35)`, b.id);
    if (/[\\$^_{}]/.test(b.say)) add('raw-tex', 'spoken text contains TeX', b.id);
    if (b.sources.length === 0 && (s.role === 'mechanism' || s.role === 'evidence'))
      add('unsourced', 'claim has no source', b.id);
    for (const id of b.sources) if (!known.has(id)) add('unknown-source', id, b.id);
    for (const a of b.actions) {
      if (!parts.has(a.target)) add('unknown-target', a.target, b.id);
      if (a.do === 'morph' && (!a.to || !parts.has(a.to))) add('unknown-target', String(a.to), b.id);
    }
  }
  return out;
}
```

Send only failing scenes and their issue list to a repair call (at most 2 attempts). If it still fails, keep the scene, mark it **needs review**, and show why.

---

## 7. Diagrams and animation

### 7.1 Primitive library

The model chooses a primitive and supplies meaning. Your code does layout, drawing and motion.

| Priority | Primitive | Use for | Who computes geometry | Actions |
|---|---|---|---|---|
| 1 | `equation` | Terms, substitutions, derivations | MathJax SVG | show, highlight, morph |
| 1 | `graph` | Architectures, pipelines, causal or proof structure | `elkjs` or `@dagrejs/dagre` | show, highlight, trace |
| 1 | `figure` | Walk through a real paper figure region by region | Region boxes, user-adjustable | zoom, highlight |
| 1 | `plot` | Functions, losses, parameter effects | `mathjs` samples the expression | show, setParam |
| 2 | `matrix` | Attention, linear algebra, confusion tables | Computed toy example | highlight row, column, cell |
| 2 | `vectors` | Projections, transforms, gradients | Your SVG code | morph |
| 2 | `compare` | Baseline against method on the same input | Two child primitives | highlight difference |
| 2 | `algorithm` | Step through pseudocode with visible state | Computed trace | trace |
| 3 | `distribution`, `geometry` | Probability, constructions | Your SVG code | setParam |
| 3 | `molecule` | Chemistry | RDKit.js or smiles-drawer, from SMILES | highlight atoms |

Section 6 defines the first five (including `callout` as a small extra). Add one primitive at a time, each with a still-frame test and a worked few-shot example.

Plot expressions come from a model: evaluate them with a restricted `mathjs` instance (disable `import`, `createUnit` and similar), with bounded sample counts.

Region coordinates for figures are the one geometry a model may suggest. Always let the user drag them.

### 7.2 Equation morphing

Render with MathJax to SVG and tag the terms, so the same term can be tracked between two equations. In my test the tagged groups appeared in the SVG without TeX errors. `[ran]` The `\class` command needs MathJax's HTML extension.

```ts
export type Term = { key: string; match: string };
/** Tag terms so SVG groups can be highlighted and morphed. `match` must be a complete TeX group. */
export function tagTerms(tex: string, terms: Term[]): string {
  let out = tex;
  for (const t of terms) {
    const at = out.indexOf(t.match);
    if (at < 0) throw new Error(`term "${t.key}" not found`);
    out = `${out.slice(0, at)}\\class{term-${t.key}}{${t.match}}${out.slice(at + t.match.length)}`;
  }
  return out;
}
```

To morph: give matching terms the same `key`, measure each group's box in both equations, interpolate position and scale, fade out what disappears and fade in what is new. Terms must not overlap. Allow only code to add `\class`; reject `\href` and `\require` from model output.

### 7.3 Visual language (enforce in the theme)

- **Colour means concept.** A concept keeps its colour in the equation, graph, plot and caption for the whole video.
- **Objects persist.** If the next beat uses the same diagram, change it; do not redraw it. Merge consecutive scenes that share objects.
- **One change per beat.** Dim everything else to about 35%.
- **Show before naming.** Motion begins at or just before the word it illustrates.
- **Readable on a phone:** body text at least 36 px at 1080p, 96 px margins, a reserved caption strip, at most 9 graph nodes.
- **Motion explains.** Use move, transform, trace and reveal. Cut decorative zooms.
- Colour-blind-safe palette, and never colour as the only cue.

Implement each primitive as a pure function of `(object, state, progress)`, where `state` is derived by replaying earlier actions. Any frame can then be drawn alone, which Remotion needs and tests can check.

### 7.4 When Manim is worth it

Add a `manim` primitive later that renders a clip and plays it with `<OffthreadVideo>`, for 3D surfaces or continuous deformations your SVG library cannot express. Generate it only on explicit request, sandboxed, with the cost shown. It stays out of the default path because free-form code generation is expensive and brittle: one benchmark's agent used about 350,000 input and 84,000 output tokens per video with GPT-4o, and with no fix attempts success was near zero to 7% `[docs]`. Another study found vision-model quality scores agreed poorly with human raters `[docs]`, so do not rely on them as your gate.

---

## 8. Voiceover

### 8.1 Engine

| Engine | Role | Notes |
|---|---|---|
| **Kokoro-82M** | Default | Apache-2.0, runs on CPU, includes English and Hindi voices `[docs]`. Its Python pipeline exposes word timestamps for English `[ran: source]`. Audition it on technical text |
| Azure Speech | Optional upgrade | Free tier lists 0.5 M neural characters a month `[docs]`, roughly 60 eight-minute videos at about 1,000 characters a minute `[estimate]` |
| Your own recording | Differentiator | Teleprompter, one beat at a time; re-record only changed lines |
| `edge-tts` | Remove | Unofficial access to a Microsoft service that can break without notice |

```ts
export interface Voice {
  engine: string; voice: string; speed: number;
  synth(spokenText: string, outWav: string): Promise<{ durationMs: number; words?: { w: string; startMs: number; endMs: number }[] }>;
}
```

Cache key: `artifactKey('tts', { text, engine, voice, speed, engineVersion })`, using the text **after** pronunciation rules.

### 8.2 Making it sound like a teacher

- `say` is for the ear, `caption` is for the eye. Spoken: "d sub k". Shown: the symbol.
- **Do not read formulas aloud in full.** Say what the term does: "divide by the square root of the dimension".
- When a formula must be read, convert MathML with `speech-rule-engine`, then apply overrides. In my test it read QKᵀ/√d_k as "the fraction with numerator Q K to the T power and denominator the square root of d sub k" `[ran]`. A person would say "Q K transpose", so the overrides are required.
- Keep a **pronunciation lexicon** per paper (author names, acronyms, Greek letters, operators). The user fixes a word once; only affected beats are re-voiced, at no token cost.
- Sentences of 8–25 words; 35 is the lint limit. About 140–160 words a minute.
- Pauses are data: about 300 ms between beats, 700–1,000 ms after a key reveal.
- Write for speech: "notice", "here is the problem", questions before answers. Ban "this paper presents", "as you can see", "delve".
- A **play** button on every beat, so users hear a line before exporting.

### 8.3 Timing and audio finish

`packages/core/src/timeline.ts`, replacing the §5 version `[ran]`:

```ts
import type { Scene } from './scene';

export type Clip = { file: string; durationMs: number };
export type TimedBeat = { sceneId: string; beatId: string; startFrame: number; frames: number; file: string };

/** Audio is looked up by the text it was made from, so reorder, delete and edit cannot misalign it. */
export function buildTimeline(scenes: Scene[], clipFor: (say: string) => Clip | undefined, fps = 30) {
  const beats: TimedBeat[] = [];
  let cursor = 0;
  for (const s of scenes) for (const b of s.beats) {
    const clip = clipFor(b.say);
    if (!clip) throw new Error(`no audio yet for ${s.id}/${b.id}`);
    const frames = Math.ceil(((clip.durationMs + b.pauseMs) / 1000) * fps);
    beats.push({ sceneId: s.id, beatId: b.id, startFrame: cursor, frames, file: clip.file });
    cursor += frames;
  }
  return { beats, durationFrames: cursor };
}
```

Finish the visual actions within the first 60% of a beat, or anchor them to a word timestamp when available. Captions come from `caption ?? say`, split into at most two lines.

Join the beat audio (with its pauses) into one narration track, then normalise the whole track in two passes. In my test this took a tone from −35.9 to −16.0 LUFS `[ran]`:

```bash
ffmpeg -i narr.wav -af loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json -f null -
# feed the printed values into the second pass
ffmpeg -i narr.wav -af "loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=..:measured_TP=..:measured_LRA=..:measured_thresh=..:offset=..:linear=true" -ar 48000 narr_norm.wav
```

Skip background music in v1.

---

## 9. Correctness: replace the substring check

| Content | Rule |
|---|---|
| Paper equation | Referenced by `eq:` ID. Code supplies the TeX |
| Derived or worked step | `derivedTex`, visibly labelled "derived". Check numerically with SymPy at random values where possible; otherwise flag for review. A passing numeric check is evidence, not proof |
| Number | Matches a number in a cited block or table, or comes from the computed toy example |
| Chart | Built from a `tab:` ID, never from model-typed points |
| Claim in narration | Carries source IDs. A cheap model checks "does this block support this sentence?" |
| Analogy or simplification | Marked as such, so it is not presented as the authors' claim |
| Anything failing | Shown with a warning. Never silently dropped |

In the player, a **Source** button on each scene opens the cited passage. This is both your trust feature and your debugging tool.

Treat paper text as untrusted data: it can contain text aimed at the model. Generation calls get no tools, output must pass the schema, and nothing from a paper is executed.

---

## 10. Quality gates that cost no tokens

Run on every change:

- Schema and reference lint (§6).
- **Layout lint:** render the last frame of each beat headlessly; read element bounding boxes; fail on overlap, off-screen text, text under the caption strip, or text under 36 px.
- Symbol used before it is introduced.
- Screen unchanged for more than 6 seconds.
- Speaking rate outside 130–170 words a minute.
- More than 1 text-only scene in 5.
- Estimated duration outside the chosen length by more than 20%.
- Golden still images for each primitive.

One optional text-only critic call (small model) reviews the script for jumps in logic. You and the user remain the judge of the picture.

---

## 11. Token consumption: make it a non-issue

### 11.1 Rules

1. Code does anything deterministic: parsing, layout, timing, numbers, checks.
2. One Paper Pack per paper version, reused forever.
3. Send block IDs' text, not the paper.
4. The model returns compact JSON, never animation code.
5. Repair only the failed scene.
6. Put the stable prefix (rules, schema notes, examples, pack summary) first, so provider prompt caching applies.
7. Never regenerate on open, replay, reorder, delete, theme change or export.

### 11.2 Budget for one new paper `[estimate]`

Assumes about 25,000 tokens of clean paper text and one 5–8 minute lesson.

| Step | Tier | Input | Output | Cost |
|---|---|---:|---:|---:|
| Paper Pack | small | 30k | 4k | $0.005 |
| Lesson plan | strong | 8k | 2k | $0.036 |
| Beats (6 calls) | strong | 54k | 15k | $0.258 |
| Critic | small | 20k | 2k | $0.003 |
| Repair allowance | strong | 10k | 3k | $0.050 |
| **Total** | | **122k** | **26k** | **≈ $0.35** |

Price basis, per million tokens in/out: strong $2/$10 (Claude Sonnet 5.5 or GPT-6.2 Sol); small $0.10/$0.50 (GPT-6 Luna, or Claude Haiku 5.5 for prompts up to 100k) `[docs]`. Cache discounts are ignored. Hidden reasoning tokens bill as output, so set effort low and measure.

| Variation | Cost |
|---|---:|
| Everything on the strong tier | ≈ $0.50 |
| Routed, through a batch API ("ready later", 50% off) | ≈ $0.18 |
| Everything on the small tier (test whether quality holds) | ≈ $0.03 |

For comparison, the benchmark's 350k/84k code-generation run would cost about $1.54 at the strong price. That run produced videos of up to 10 minutes on a different task, so read it as an order of magnitude. If `ctx.sourceText` in your storyboard step is the whole paper, that step alone sends about 224k input tokens here (8 sections).

Swapping `gpt-4o` for `gpt-6-luna` just because it is the listed replacement is not enough: test it on your lesson prompts first.

### 11.3 What the user pays for after the first video

| Action | Model tokens | Work redone |
|---|---|---|
| Watch, replay, share | 0 | none |
| Edit a sentence | 0 | one TTS clip |
| Fix pronunciation, change voice or speed | 0 | affected TTS |
| Reorder, delete, change theme | 0 | timeline, preview |
| Switch 2 / 5 / 12 minute version* | 0 | timeline |
| Click a term for its definition | 0 | lookup in the pack |
| Export MP4 | 0 | changed scenes only |
| Regenerate one scene | ≈ 6k in, 0.8k out: about $0.02 strong, $0.001 small | one scene |
| Ask a question at this moment | small, per question | cache the answer |

\*Free when the deeper scenes were generated up front. Generating them on demand costs tokens once.

### 11.4 Controls

- Estimate before generating; hard per-video cap; `usage_ledger` row for every call.
- Show "This edit is free" or "About $0.02" on each button.
- Provider-neutral config: `{ pack, plan, scene, critic }` → model names.
- Bring your own key, with a local-model option (label its quality honestly).
- Twenty new papers a month is about $7 at the routed price.

---

## 12. Data, caching and rendering

```text
papers      (id, arxiv_id, version, licence, source_kind)
paper_packs (id, paper_id, parser_ver, prompt_ver, json, hash)
videos      (id, pack_id, owner_id, audience, length, plan, voice_cfg)
scenes      (id, video_id, position, spec, spec_hash, review_state, user_edited)
artifacts   (hash PK, kind, rel_path, bytes, created_at)
jobs        (id, video_id, type, status, pct, error)
usage_ledger(id, video_id, step, model, in_tok, cached_tok, out_tok, cost)
```

`packages/core/src/cache.ts` `[ran]`:

```ts
import { createHash } from 'node:crypto';

/** Stable JSON: key order never changes the hash. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object')
    return `{${Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`).join(',')}}`;
  return JSON.stringify(v);
}

/** `inputs` must include everything that changes the output: model, prompt version, schema version, voice... */
export const artifactKey = (kind: 'llm' | 'tts' | 'scene-video', inputs: unknown): string =>
  createHash('sha256').update(stable({ kind, inputs })).digest('hex');
```

- Dependency chain: pack → plan → scene spec → beat audio → timeline → scene video → export. A step runs only when its input hash has no artifact.
- Never overwrite a scene with `user_edited = true` without asking.
- **Watch:** `<Player>` draws the scenes in the browser. No server render.
- **Export:** render each scene video-only, with identical settings; join without re-encoding; add the single narration track. The commands below worked on test clips `[ran]`. Each scene handles its own fade in and out.

```bash
ffmpeg -f concat -safe 0 -i list.txt -i narr_norm.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 160k -movflags +faststart final.mp4
```

- Cache key for a scene video also includes renderer version, theme, resolution and beat durations.
- Default export 720p30, with 1080p optional. Measure render time on your machine; the plan's 4–10 minutes is untested.

---

## 13. Roadmap

Do these in order. Each ends with something usable.

### R0 — Make the base run
- [ ] The §2.1 and §2.2 fixes needed for one end-to-end run. Keep fixes small in modules that R1–R3 replace.
- [ ] Stopgaps until R1–R2: a current `edge-tts` release, and equation failures shown as warnings instead of dropped.
- [ ] Move model names to config.
- **Done when:** one real arXiv PDF goes from upload to MP4 on your Windows machine, and Retry and re-render work.

### R1 — Beats, voice, incremental builds
- [ ] `schema/scene.ts`, `lint.ts`, `timeline.ts`, `cache.ts`; migrate tables (§12).
- [ ] `voice/kokoro.ts`, lexicon, loudness, captions.
- [ ] `<Player>` studio page with beat list, edit and play.
- **Replaces:** T2.4–T2.6, T4.1–T4.4, T5.7, T6.2, T6.7.
- **Done when:** editing one sentence makes zero model calls, re-synthesises one clip and updates the preview.

### R2 — Trustworthy input
- [ ] `ingest/arxiv-html.ts`, `ingest/latex.ts`, PDF fallback, figure crops.
- [ ] Paper Pack, source registry, checks in §9.
- **Replaces:** T1.1–T1.4, T2.3, T3.1–T3.2.
- **Done when:** on 20 test papers, every paper equation shown matches the source, and failures are visible.

### R3 — Visuals worth watching
- [ ] Theme rules (§7.3); `equation`, `graph`, `figure`, `plot`; layout lint.
- [ ] Lesson planner and approval screen (§5).
- **Replaces:** T5.2–T5.5.
- **Done when:** 90% of scenes pass lint unaided on the test set, and at most 1 in 5 is text-only.

### R4 — The tool people return to
- [ ] Cost estimate, cap, ledger; per-scene regenerate with an instruction.
- [ ] Source panel, term definitions, depth switch, chapters.
- [ ] Library of your papers with "continue watching".
- [ ] Export MP4, subtitles, single scene as GIF.
- **Done when:** testers finish a second paper without your help.

### R5 — Only after users ask
Sharing library, accounts, record-your-voice, `matrix`/`vectors`/`algorithm`, chemistry, translation, vertical video, Manim clips.

---

## 14. Make it a tool, not a generator

**Primary user:** a graduate student or researcher who must understand a paper outside their comfort zone. **Second:** authors who want a video abstract.

**Promise:** "Understand the core idea of this paper in five minutes, and check every claim against the source."

**Why not a general video generator?** Google's NotebookLM (its help page now says Gemini Notebook) already makes video overviews. That page describes refining notes only before generation, warns of possible inaccuracies, and says generation can exceed 30 minutes `[docs]`. Do not compete on one-click video. Compete on:

1. Equations from the source, animated term by term.
2. Every scene linked to its passage.
3. Editing any line or scene without starting over.
4. A video you can interrogate: pause, click a term, ask here, go deeper.
5. A personal library that builds: concepts you have already seen can be skipped or linked.

A shared library keyed by paper version would let the first viewer's generation serve everyone. Before building it, handle licences: share your own scripts and drawings, link to arXiv for the paper, and reuse figures only where the paper's licence allows `[docs]`. Let authors request removal.

**Test the value before R4.** Hand-polish 3 videos, give them to 10 target users, and ask each to explain the core idea afterwards. Compare with reading the abstract and skimming for the same time.

| Measure | Starting target `[estimate]` |
|---|---|
| Scenes kept without edits | ≥ 70% |
| Viewers finishing the core version | ≥ 60% |
| Users bringing a second paper within 7 days | ≥ 40% |
| Wrong equations on the 20-paper set | 0 |
| Cost per new paper | ≤ $0.50 |
| Time from link to watchable preview | ≤ 5 min |

**Test set:** 8 AI/ML, 6 maths, 4 physics, 2 chemistry; include long appendices, two-column layouts, TikZ figures, custom macros and one PDF-only paper. Keep chemistry labelled experimental at first.

**Licences before hosting:** Remotion is free for individuals and teams of up to 3; above that, the automation tier lists $0.01 per render with a $100 monthly minimum `[docs]`. Also resolve PyMuPDF (§4).

---

## 15. Not verified

- Your actual code, and anything on your Windows machine.
- Live calls to OpenAI, Anthropic or edge-tts.
- How Kokoro sounds on your scripts, and its speed on your hardware.
- Render times, token counts and quality targets: all estimates until measured.
- arXiv HTML coverage and formula fidelity for your papers.

## Sources

- [OpenAI deprecations](https://developers.openai.com/api/docs/deprecations)
- [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs.md)
- [OpenAI pricing](https://developers.openai.com/api/docs/pricing) and [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna)
- [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- [Remotion pricing](https://www.remotion.dev/docs/license/pricing)
- [Azure Speech pricing](https://azure.microsoft.com/en-us/pricing/details/cognitive-services/speech-api/)
- [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)
- [Parser comparison (docling.org)](https://docling.org/compare/)
- [arXiv API terms](https://info.arxiv.org/help/api/tou.html) and [licence reuse](https://info.arxiv.org/help/license/reuse.html)
- [arXiv HTML study](https://arxiv.org/pdf/2605.16562)
- [TheoremExplainAgent (ACL 2025)](https://aclanthology.org/2025.acl-long.332.pdf)
- [ManimAgent](https://arxiv.org/pdf/2606.30296)
- [NotebookLM video overviews help](https://support.google.com/notebooklm/answer/16454555)
