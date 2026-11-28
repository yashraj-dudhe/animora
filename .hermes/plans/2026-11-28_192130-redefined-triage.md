# Animora — triage of `redefined.md`, and what I will implement

Date: 2026-11-28
Inputs: `redefined.md` (written against the 2026-11-27 plan, not this repo), the
actual code in `C:\Users\Yashraj\Desktop\Animora`.
Decisions below are mine; each is justified by code evidence or by the product
goal: **good visuals and actually correct content**, single user, Windows laptop,
LongCat-2.5 as the model.

## 0. Already done this session

- 24 fps is now the default (`packages/renderer/src/Root.tsx`, `.env.example`,
  `.env.local`). Found and fixed a latent sync bug while doing it:
  `packages/core/src/timeline.ts` hardcoded 30 fps while the composition used
  the env value, so any non-30 fps render would have drifted out of sync.
  `renderFps()` is now the single source and `render-job.ts` passes it through.
  Tests: 89 core + 9 renderer + 3 db + 3 web green; typecheck clean; commit 2815eec.

## 1. redefined.md claims I checked against the real code

| Claim in redefined.md | Reality in this repo | Consequence |
|---|---|---|
| `gpt-4o` / `gpt-4o-mini` retire 14 Jan 2027, must migrate | We use LongCat-2.5 via `LLM_BASE_URL`/`LLM_MODEL` (`.env.local`). No OpenAI models anywhere. | Moot. Model names are already config. |
| `@remotion/subtitles` does not exist | True, and we never used it — `packages/renderer/src/scenes/Subtitles.tsx` is our own. | Already fine. |
| `pymupdf4llm==0.0.99` does not exist | True; resolved earlier to a working pin in `scripts/requirements.txt`. | Already fixed. |
| Upload writes a file but never inserts the `videos` row | False: `apps/worker/src/http-api.ts:110` calls `createVideo` before `enqueueJob`. | Nothing to do. |
| `useCurrentFrame()` inside `<Sequence>` makes the equation step index `NaN` | Not reproducible: `Animora.tsx:18` wraps `SceneSwitch` in `<Sequence from durationInFrames>`, and `EquationScene` computes a bounded index from `frame`/`durationFrames` with `Math.min`. No NaN path. | Claim is about a different codebase. |
| Render only allowed when `ready`, so retry is refused | The route (`http-api.ts:129`) only needs `spec` and `audio`, both persist after a failed render. Retry works. | Nothing to do. |
| Audio keyed by scene index, so delete/reorder misaligns | True: `pipeline.ts:204` uses `audio[String(i)]`, timeline looks up by index. | Real issue — fix with content-hash keys (Phase 2). |
| Up to 82 scenes vs schema max 40 | True in principle; `normalizeSpec` now clamps to 40 and drops leading duplicate titles. | Partly handled; a per-section budget is still worth adding (Phase 2). |
| Substring grounding rejects correct maths, accepts junk like `V` | `validate.ts` squashes both sides (case, whitespace, `\text{}`, `$`, backslashes) and checks substring. Very short model output can pass; flattened PDF maths can fail. | Real weakness. Replaced properly in Phase 2 by a source registry where the code supplies TeX. |

Bottom line: the document's *diagnosis* is largely right, its *P0 list* is mostly
about a different code state and a provider we do not use. I will take the
design ideas and skip the panic items.

## 2. Keep, and build

**K1. Source registry instead of retyped maths.** Equations are referenced by id
(`eq:3`) and the code injects the TeX from the extracted LaTeX. Kills both false
negatives and invented formulas. Files: new `packages/core/src/registry.ts`,
`extractEquations` gains ids, storyboard prompt asks for refs instead of `tex`.

**K2. Figures for arXiv papers.** Crop page regions around captions (vector art
survives; `get_images()` finds nothing in TikZ papers). Ship caption plus the
referring paragraph with each figure. Compiling TikZ to SVG is *not* in the
first slice — too heavy for the gain.

**K3. Beat-level timing.** One spoken sentence plus its visual actions per beat,
instead of one animation per scene. This is what makes narration and motion lock
together, and it makes "edit one sentence" cost one TTS clip, not a re-render.

**K4. Visual primitives, code-computed geometry.** Priority order: `equation`
with term tagging/morphing, `graph` (dagre layout, trace/highlight), `figure`
with draggable zoom regions, `plot` (sampled locally with a restricted evaluator).
The model chooses a primitive and its meaning; it never returns drawing code.

**K5. Watch without rendering.** A Remotion Player page that streams
`storage/` over HTTP. Today every visual check costs a 10-minute export; this is
the single biggest quality lever, because "good visuals" is an iteration loop.

**K6. Hash-based incremental rebuild.** Artifact key = hash(inputs); editing a
sentence re-synthesises one clip and re-renders affected scenes only. Extends the
existing LLM record cache to TTS and scene videos.

**K7. Zero-token lint gates.** Unknown refs, duplicate object ids, text-only
ratio (max 1 in 5), raw TeX in spoken lines, symbol-before-definition, and a
layout check on rendered frames (overlap, off-screen, text under the caption
strip, sub-36px text).

**K8. Lesson plan + approval before spend.** Show 8–15 one-line goals with their
intended visual and estimated cost; user edits, then generation runs. Also gives
us depth tags (`core`/`deeper`/`proof`) so 2/5/12-minute versions are filters.

## 3. Adapt, do not copy

- **Schema v2 (all fields required, `.nullable()`, no tuples):** good hygiene,
  but our provider rejects strict schemas anyway, so we are on `json_object` +
  tolerant parsing. I will adopt the *ideas* (required fields, explicit ids,
  `sources[]` on every claim) inside the existing schema rather than rewriting it
  wholesale.
- **Kokoro local voice:** attractive (free, re-runnable) but unproven on this
  hardware and on technical text. Defer until SAPI voice quality becomes the
  complaint. Do now: loudness normalisation (~2 passes, cheap, audible gain).
- **arXiv HTML before LaTeX:** our arXiv path already prefers the LaTeX e-print,
  which is strictly better for maths. Keep LaTeX first; add HTML only if a paper
  has no source.
- **Cost estimate / cap / ledger:** build a minimal version (per-step token log +
  estimate on the approval screen) once K8 exists. Skip hard caps and per-user
  quotas for a single-user tool.

## 4. Drop or defer (with reason)

- Postgres + Redis + BullMQ: no speed benefit for one worker; real cost in
  migrations and ops. Revisit only if two concurrent papers become a requirement.
- Manim primitive: expensive and brittle; our SVG primitives cover 3B1B-style 2D.
- Docling benchmark, chemistry/molecule primitives, accounts, sharing, vertical
  video: explicitly post-user-demand.
- "Drop the scene silently when repair fails": agree in principle — but show it,
  do not hide it (K7 lint + review flag).

## 5. Order I recommend

**Phase 1 — see changes instantly (K5, K6-lite).**
T1.1 Serve `storage/` over HTTP from the worker (`GET /media/*`), absolute paths
     replaced by URLs in props (fixes `staticFile()` on absolute paths too).
T1.2 `apps/web/app/studio/[id]/page.tsx`: Remotion `<Player>` bound to the video's
     spec+timeline, with the beat list beside it.
T1.3 TTS cache keyed by `hash(text+voice)`, so unchanged lines cost nothing.
Verify: edit one line in the review page → only that clip is re-synthesised, and
the studio page shows the change with no render job. Acceptance: < 30 s from edit
to watching.

**Phase 2 — correct content (K1, K2).**
T2.1 `registry.ts`: blocks, equations (with ids and TeX), figures, tables.
T2.2 arXiv e-print figure crops: caption search + page region render to PNG.
T2.3 Storyboard returns `ref`s; renderer draws registry TeX; validator checks ids,
     not substrings; failures surface as review flags, not silent drops.
Verify: run 5 papers end to end; every displayed equation equals the source;
acceptance: 0 wrong equations, figures present on ≥ 3 of 5.

**Phase 3 — visuals worth watching (K3, K4, K7).**
T3.1 Equation morphing (term tagging, box interpolation, MathJax SVG).
T3.2 `graph` primitive + trace/highlight actions.
T3.3 `figure` regions with user-draggable boxes.
T3.4 Lint gates + frame-level layout check.
Acceptance: ≤ 1 text-only scene in 5; 90% of scenes pass lint unaided.

**Phase 4 — lesson design (K8) and cost.**
Approval screen with goals/cost; depth tags; per-scene regenerate with an
instruction; token ledger.

## 7. Competitive reference: alphaXiv (checked 2026-11-28)

Sources: `@askalphaxiv` status 2124901790193967187 and `alphaxiv.org/abs/2611.17334`
("Unbundling Multimodal Vision Encoding"), plus searches for their method.

What they ship:
- Every trending paper gets a **2-minute, 3Blue1Brown-style video** on its page,
  generated by GLM-5.4 (previously Opus 5.5). One model, end to end.
- The same page carries an "AI Overview" (section-by-section prose with the
  paper's figures inline), an audio section, and community discussion.
- Their own claim: these are primers, "might not match the top 1% of human-made
  explainers", best used *before* reading the paper.

What to borrow (fits what we already have):
- **One structured explanation, several outputs.** Our registry already gives
  blocks + figures; adding a readable "overview" (prose with figures inline) and
  an audio-only player costs little and matches how people actually use these.
- **2-minute core cut as the default.** We currently target 5-10 min. Ship a
  2-min core version first; longer cuts are filters over depth tags (K8).
- **Figures in context**, not only as standalone scenes: pair each extracted
  figure with the block that refers to it (we have captions; add referring text).
- **Audio is a first-class output.** We already synthesise per-line clips;
  exposing them as a player is nearly free.

What not to copy:
- Depending on one frontier model for both content and animation. Our provider
  is LongCat-2.5; we cannot buy GLM-5.4's animation ability, and their output is
  admitted to be a primer. Our edge is grounding, editability and cost control.
- Homepage/trending distribution and community features.

Nearby prior art worth reading: MINARD (`2606.12576`, region-decomposed figure
walkthroughs — validates the `figure`-with-regions primitive) and Preacher
(`2508.09632`, top-down decomposition then bottom-up segment generation).

## 8. First decision needed

Phase 1 is the one I would start now: it does not change content, it makes every
later visual/content change verifiable in seconds instead of ten minutes, and it
fixes the `staticFile()` absolute-path trap on the way. Say go and I will
implement T1.1–T1.3 with tests, then report before starting Phase 2.
