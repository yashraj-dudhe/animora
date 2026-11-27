# Animora — Turn research papers into 3Blue1Brown-style explainer videos

Date: 2026-11-27 · Status: plan (not started) · Workspace: `C:\Users\Yashraj\Desktop\Animora`

---

## 1. Goal

A web app where a user uploads a research-paper PDF (maths / physics / chemistry / AI-ML / any field) and gets back a clear, narrated, animated explainer video whose visuals are *pedagogical* — progressive equation builds, highlighting, diagrams, slow zooms on figures — not VFX.

## 2. Current context / assumptions

- The workspace `C:\Users\Yashraj\Desktop\Animora` is **empty**. Greenfield. Nothing to preserve.
- Available on this machine (verified): Node v22.17.0, pnpm 10.13.1, Python 3.11.15, ffmpeg 2026-06-15 (with ffprobe), git 2.56.1. No Docker required.
- Nothing is deployed anywhere yet. There is no existing codebase, no brand, no users.
- Assumptions taken (say so if any are wrong — they change the plan):
  1. **Single user / invite-only for v0.1.** No accounts, no billing, no quotas. A shared secret protects the API. Multi-tenant is a later phase.
  2. **Landscape 16:9, 1920×1080, 30 fps** default (YouTube-style explainer). Vertical 9:16 is a config flag, not a separate build.
  3. **Renderer = Remotion (TypeScript/React)** for v1. Rationale: the whole rest of the product is TypeScript; Remotion ships images/text/charts/diagrams and per-frame determinism, renders in headless Chromium, and its `<Player>` lets us show an instant preview in the review UI for free. Manim (the actual 3Blue1Brown engine) is the upgrade path for pure-math papers — the scene DSL below is deliberately renderer-agnostic so a `manim` adapter can slot in later. See §10.
  4. **LLM = OpenAI** (`gpt-4o-mini` for chunk summaries, `gpt-4o` for storyboard + voiceover) behind a provider interface, so Anthropic/Azure OpenAI can be swapped by changing one file and two env vars.
  5. **TTS = `edge-tts`** (free, no key, good neural voices, word-level VTT output). Swappable for Azure/ElevenLabs later; user is Microsoft-centric so Azure TTS is the natural paid upgrade.
  6. **Human-in-the-loop is a first-class step, not a fallback.** Fully automatic "paper → video" is a research-grade problem; the quality lever is that the user can read and edit the script/storyboard before spending render time. v0.1 is therefore *semi-automatic by design*.
  7. **Equations must be grounded in the source text.** The LLM is forbidden from inventing TeX; every equation step is validated as a substring of the extracted paper text, otherwise the scene is dropped or sent to a bounded repair pass. This is the single most important correctness rule in the system.
  8. Storage is local disk under `storage/` behind an interface (`Storage` port) so S3/R2 can replace it later. Postgres holds all metadata and the generated `VideoSpec` JSON.

## 3. Architecture / proposed approach

```
PDF ──▶ [extract]  markdown + figure assets
             │
             ▼
        [outline]  LLM: title, field, TL;DR, sections, glossary
             │
             ▼
        [storyboard]  LLM per section: typed scene DSL (title/point/equation/figure/chart/summary)
             │
             ▼
        [validate]  zod + equation-grounding + asset-existence  ──▶ repair pass (≤2)
             │
             ▼
        [voiceover]  LLM per scene: spoken script
             │
             ▼
        [TTS]  edge-tts per line → mp3 + VTT ──▶ buildTimeline()  (audio-driven: visuals follow narration)
             │
             ▼
        [review UI]  user reads/edits the spec, then clicks Render
             │
             ▼
        [Remotion render]  1080p30 mp4 + burned/imported subtitles
             │
             ▼
        Postgres job row (status/stage/pct) ◀── polled by the web UI every 2 s
```

The pipeline is a chain of **pure functions over JSON**, each one independently testable, orchestrated by a BullMQ worker (one process, concurrency 1 for renders). Every step checkpoints into the `videos` row so a crash resumes from the last completed step instead of restarting.

Repository (pnpm workspace, one repo, three processes):

```
Animora/
  package.json  pnpm-workspace.yaml  tsconfig.base.json  .env.example  .gitignore  README.md
  packages/
    core/       schema (zod), LLM wrapper + cache, prompts, extract bridge, validate, tts, timeline, pipeline steps
    db/         drizzle schema + client + migrations
    renderer/   Remotion composition, theme, one component per scene kind, render entrypoint
    worker/     BullMQ worker process (runs the pipeline)
  apps/
    web/        Next.js 15 App Router: upload, library, status, review/editor, result
  scripts/
    extract_pdf.py  requirements.txt
  storage/      gitignored: uploads/, assets/, audio/, out/
```

Ports: web `:3000`, worker no port (queue consumer), Postgres `5433`, Redis `6380` (reuse the existing local instances from the TradePro setup; no new infrastructure).

## 4. Tech stack (exact versions to install)

| Concern | Choice | Why |
|---|---|---|
| Web | Next.js 15 (App Router) + React 19 + Tailwind 4 | known stack, route handlers = API |
| Language | TypeScript 5.7, `strict: true` everywhere | one language across app + renderer |
| Validation | zod 3.23 | schemas shared between LLM output, API, renderer props |
| DB | Postgres 16 + drizzle-orm 0.36 + postgres.js 3 | JSONB for the spec, SQL for the rest |
| Migrations | drizzle-kit 0.28 | |
| Queue | bullmq 5 + ioredis 5 | render is long-running and must be retried/resumed |
| Renderer | remotion 4 (`@remotion/cli`, `@remotion/bundler`, `@remotion/renderer`, `@remotion/subtitles`, `@remotion/player`) | React→MP4, frame-deterministic |
| Math | katex 0.16 | server-side `renderToString` inside Remotion |
| TTS | edge-tts 6 (pip) | free, word-level VTT, no API key |
| PDF | pymupdf4llm 0.0.99 + pymupdf 1.25 (pip, in `.venv`) | text+layout→markdown, image extraction |
| LLM | openai 4.x Node SDK | structured outputs (`response_format: json_schema`, strict) |
| Tests | vitest 2 + @testing-library/react | |
| Lint/format | prettier (no eslint config battles in v1) | |

## 5. Domain model — the scene DSL (the heart of the system)

This is the contract between the LLM and the renderer. Everything downstream is mechanical once this is fixed. File: `packages/core/src/schema/video.ts`.

```ts
import { z } from 'zod';

export const EquationStepSchema = z.object({
  tex: z.string().min(1),
  highlight: z.array(z.string()).default([]),      // literal substrings of `tex`
  note: z.string().max(90).optional(),             // small annotation line under the equation
});

export const ChartSeriesSchema = z.object({
  label: z.string(),
  points: z.array(z.tuple([z.number(), z.number()])).min(2),
});

export const ChartSchema = z.object({
  kind: z.enum(['line', 'bar']),
  xLabel: z.string(), yLabel: z.string(),
  series: z.array(ChartSeriesSchema).min(1).max(4),
  yMin: z.number().optional(), yMax: z.number().optional(),
});

const Voiceover = z.string().min(8).max(260);      // one to three spoken sentences

export const SceneSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('title'),   heading: z.string().max(90),
             sub: z.string().max(140).optional(), voiceover: Voiceover }),
  z.object({ kind: z.literal('point'),   heading: z.string().max(80),
             bullets: z.array(z.string().max(90)).min(1).max(4), voiceover: Voiceover }),
  z.object({ kind: z.literal('equation'),heading: z.string().max(80).optional(),
             steps: z.array(EquationStepSchema).min(1).max(10), voiceover: Voiceover }),
  z.object({ kind: z.literal('figure'),  assetId: z.string(),          // must exist in sources
             caption: z.string().max(140),
             zoomFrom: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
             voiceover: Voiceover }),                                  // x,y,w,h in 0..1 image coords
  z.object({ kind: z.literal('chart'),   chart: ChartSchema,
             caption: z.string().max(140), voiceover: Voiceover }),
  z.object({ kind: z.literal('summary'), heading: z.string().max(80),
             bullets: z.array(z.string().max(90)).min(2).max(5), voiceover: Voiceover }),
]);

export const VideoSpecSchema = z.object({
  title: z.string().max(90),
  paperTitle: z.string().max(200),
  paperRef: z.string().max(200).optional(),                       // arXiv id / URL
  field: z.string().max(40),
  palette: z.enum(['blue', 'green', 'amber', 'mono']).default('blue'),
  scenes: z.array(SceneSchema).min(3).max(40),
  sources: z.array(z.object({ assetId: z.string(), path: z.string() })).default([]),
  glossary: z.array(z.object({ term: z.string().max(40), def: z.string().max(140) })).max(12).default([]),
});

export type VideoSpec = z.infer<typeof VideoSpecSchema>;
export type Scene = z.infer<typeof SceneSchema>;
export type SceneKind = Scene['kind'];
```

Rules encoded in the schema on purpose (they are cheap to enforce and expensive to debug later): ≤4 scenes per concept, ≤10 equation steps, ≤260 chars of voiceover per scene (≈15 s of speech), ≤40 scenes total (≈8 min), at most 12 glossary terms.

### Timeline derivation (audio-driven)

`packages/core/src/timeline.ts` — visuals are timed **from** the narration, never the reverse. Unit-testable without any audio present.

```ts
export type AudioClip = { src: string; durationMs: number; captions: Caption[] }; // Caption = {startMs,endMs,text}
export type TimedScene = { scene: Scene; startFrame: number; durationFrames: number; audioSrc?: string };
export const FPS = 30;
const GAP_FRAMES = Math.round(FPS * 0.25);
const WORDS_PER_SEC = 2.6;                       // conservative spoken rate

export function fallbackFrames(voiceover: string): number {
  const words = voiceover.trim().split(/\s+/).length;
  return Math.max(3 * FPS, Math.ceil((words / WORDS_PER_SEC) * FPS) + FPS);
}

export function buildTimeline(
  spec: VideoSpec,
  audio: Record<string, AudioClip>,              // key = scene index as string
  fps = FPS,
): { scenes: TimedScene[]; durationFrames: number; subtitles: Caption[] } {
  const scenes: TimedScene[] = [];
  const subtitles: Caption[] = [];
  let cursor = 0;
  spec.scenes.forEach((scene, i) => {
    const clip = audio[String(i)];
    const durationFrames = clip ? Math.round((clip.durationMs / 1000) * fps) : fallbackFrames(scene.voiceover);
    scenes.push({ scene, startFrame: cursor, durationFrames, audioSrc: clip?.src });
    if (clip) for (const c of clip.captions)
      subtitles.push({ startMs: (cursor / fps) * 1000 + c.startMs, endMs: (cursor / fps) * 1000 + c.endMs, text: c.text });
    cursor += durationFrames + GAP_FRAMES;
  });
  return { scenes, durationFrames: cursor - GAP_FRAMES, subtitles };
}
```

`caption` offsets are absolute milliseconds into the video, which is exactly what `@remotion/subtitles` wants. No ffmpeg audio concatenation is needed at all: each scene's mp3 is laid down with `<Sequence from={startFrame}><Audio src={…}/></Sequence>`.

## 6. Step-by-step tasks

Global convention — **every code task below follows the same four-beat loop**:

```
Red:   run the failing test, paste the assertion output
Green: run it again, paste "passed"
Commit: git add -A && git commit -m "<conventional message>"
```

All commands run from `C:\Users\Yashraj\Desktop\Animora`. Bash/MSYS shell. Expected outputs are given as what a correct implementation prints.

---

### Phase 0 — Scaffold

**T0.1 Create the workspace**
Files: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`, `.env.example`

`package.json`:
```json
{
  "name": "animora", "private": true, "packageManager": "pnpm@10.13.1",
  "scripts": {
    "dev": "pnpm --filter @animora/web dev",
    "worker": "pnpm --filter @animora/worker start",
    "typecheck": "pnpm -r typecheck",
    "test": "pnpm -r test",
    "db:migrate": "pnpm --filter @animora/db migrate",
    "extract": "python scripts/extract_pdf.py"
  }
}
```
`pnpm-workspace.yaml`:
```yaml
packages: [apps/*, packages/*]
```
`tsconfig.base.json`:
```json
{ "compilerOptions": { "target": "ES2022", "module": "ESNext", "moduleResolution": "Bundler",
  "strict": true, "esModuleInterop": true, "skipLibCheck": true, "resolveJsonModule": true,
  "declaration": false, "noUncheckedIndexedAccess": true, "forceConsistentCasingInFileNames": true } }
```
`.gitignore`: `node_modules`, `.next`, `dist`, `storage`, `.venv`, `*.log`, `.env`
`.env.example`:
```
OPENAI_API_KEY=sk-...
DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/animora
REDIS_URL=redis://127.0.0.1:6380
AUTH_TOKEN=change-me
STORAGE_DIR=./storage
PY=python
```

Verify: `pnpm install` → `Done in 3.2s` (no packages yet is fine). Commit `chore: scaffold workspace`.

---

**T0.2 Create the Next.js web app**
Command (exact):
```bash
pnpm create next-app@latest apps/web --typescript --tailwind --app --no-src-dir --no-eslint --import-alias "@/*" --use-pnpm
```
Expected: `Success! Created apps/web at ...`. Then add `"typecheck": "tsc --noEmit"` and `"test": "vitest run"` to `apps/web/package.json`.
Verify: `pnpm --filter @animora/web typecheck` → exit 0, no output. Commit `chore(web): next.js app`.

---

**T0.3 Create `packages/core` with the scene DSL**
Files: `packages/core/package.json` (`name: @animora/core`, deps: `zod`), `tsconfig.json` (extends base), `vitest.config.ts`, `src/schema/video.ts` (§5 contents).
Red: `pnpm vitest run packages/core` → `Error: No test files found` is acceptable here; instead write `src/schema/video.test.ts` first asserting `VideoSpecSchema.safeParse({scenes:[]}).success === false`.
Green: same command → `Tests  1 passed`.
Commit `feat(core): scene DSL schema`.

---

**T0.4 Create `packages/db`**
Files: `packages/db/package.json` (`@animora/db`, deps `drizzle-orm`, `postgres`), `drizzle.config.ts`, `src/schema.ts`, `src/client.ts`.

`src/schema.ts`:
```ts
import { pgTable, uuid, text, jsonb, integer, timestamp } from 'drizzle-orm/pg-core';
export const videos = pgTable('videos', {
  id: uuid('id').defaultRandom().primaryKey(),
  status: text('status').notNull().default('queued'),   // queued|extracting|outlining|storyboarding|validating|voicing|ready|rendering|done|failed
  stage: text('stage').notNull().default('queued'),
  pct: integer('pct').notNull().default(0),
  error: text('error'),
  sourcePath: text('source_path'),
  sourceText: text('source_text'),
  assets: jsonb('assets').$type<Asset[]>().notNull().default([]),
  spec: jsonb('spec').$type<unknown>(),
  audio: jsonb('audio').$type<unknown>(),
  timeline: jsonb('timeline').$type<unknown>(),
  outPath: text('out_path'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
export type Asset = { id: string; path: string; page: number; width: number; height: number };
export type VideoRow = typeof videos.$inferSelect;
```
`src/client.ts`:
```ts
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';
export const db = drizzle(postgres(process.env.DATABASE_URL!), { schema });
```
Generate migration: `cd packages/db && pnpm drizzle-kit generate` → `1 migration generated`. Apply: `pnpm db:migrate` → exit 0. Commit `feat(db): videos table`.

---

**T0.5 Create `packages/renderer` with a Remotion hello-world**
Files: `packages/renderer/package.json` (`@animora/renderer`, deps `@remotion/cli @remotion/bundler @remotion/renderer katex react react-dom`, peerDeps same react), `remotion.config.ts`, `src/index.ts`, `src/Root.tsx`, `src/Hello.tsx`.
`src/index.ts`:
```ts
import { registerRoot } from '@remotion/root';   // actual: import {registerRoot} from 'remotion'
import { RemotionRoot } from './Root';
registerRoot(RemotionRoot);
```
Correct import for Remotion 4: `import { registerRoot } from 'remotion';`
`Root.tsx` registers `<Composition id="Hello" durationInFrames={90} fps={30} width={1920} height={1080} component={Hello} defaultProps={{}}/>`.
Red: `cd packages/renderer && npx remotion render src/index.ts Hello out/hello.mp4` → fails (module missing).
Green: same → `Rendered Hello in 8.4s` and `out/hello.mp4` exists (assert with `test -f out/hello.mp4 && echo OK`).
Commit `feat(renderer): remotion scaffold`.

---

**T0.6 Create `apps/worker` skeleton**
Files: `apps/worker/package.json` (`@animora/worker`, deps `bullmq ioredis`), `src/index.ts`:
```ts
import { Worker } from 'bullmq';
const worker = new Worker('animora', async (job) => {
  const { runPipeline } = await import('@animora/core/pipeline');
  await runPipeline(job.data.videoId, (stage, pct) => job.updateProgress({ stage, pct }));
}, { connection: { url: process.env.REDIS_URL }, concurrency: 1 });
worker.on('completed', (j) => console.log('done', j.id));
worker.on('failed', (j, e) => console.error('failed', j?.id, e.message));
console.log('worker listening');
```
Verify: `pnpm --filter @animora/worker typecheck` → exit 0. Do not start it yet. Commit `feat(worker): queue consumer skeleton`.

---

### Phase 1 — Paper ingestion

**T1.1 Python extraction script**
Files: `scripts/requirements.txt`, `scripts/extract_pdf.py`

`requirements.txt`:
```
pymupdf==1.25.1
pymupdf4llm==0.0.99
```
`scripts/extract_pdf.py` (complete):
```python
"""Usage: python scripts/extract_pdf.py INPUT.pdf OUTDIR
Writes OUTDIR/paper.md and OUTDIR/manifest.json, prints the manifest JSON to stdout."""
import json, sys, pathlib
import fitz  # pymupdf
import pymupdf4llm

def main() -> None:
    src, outdir = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    outdir.mkdir(parents=True, exist_ok=True)
    md_path = outdir / "paper.md"
    md_path.write_text(pymupdf4llm.to_markdown(src), encoding="utf-8")

    doc = fitz.open(src)
    assets, seen = [], set()
    for page in doc:
        for img in page.get_images(full=True):
            xref = img[0]
            if xref in seen:
                continue
            seen.add(xref)
            info = doc.extract_image(xref)
            if info["width"] < 200 or info["height"] < 200:   # skip rules/logos
                continue
            aid = f"fig-{len(assets)+1:02d}"
            p = outdir / f"{aid}.{info['ext']}"
            p.write_bytes(info["image"])
            assets.append({"id": aid, "path": str(p.resolve()), "page": page.number + 1,
                           "width": info["width"], "height": info["height"]})
    manifest = {"markdown": str(md_path.resolve()), "assets": assets,
                "pages": doc.page_count, "title": (doc.metadata or {}).get("title", "")}
    (outdir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest))

if __name__ == "__main__":
    main()
```
Setup: `python -m venv .venv && .venv/Scripts/pip install -r scripts/requirements.txt` (Windows) → `Successfully installed pymupdf-1.25.1 pymupdf4llm-0.0.99`.
Smoke test: `python scripts/extract_pdf.py test.pdf storage/probe` → prints JSON with `"pages": N` and a non-empty `assets` list; `grep -c '\\$\\$' storage/probe/paper.md` returns ≥ 1 for a math paper.
Commit `feat(extract): pdf to markdown + figure manifest`.

**T1.2 Node bridge to the extractor**
Files: `packages/core/src/extract.ts`, `packages/core/src/extract.test.ts`
```ts
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);

export type ExtractResult = { markdown: string; assets: Asset[]; pages: number };

export async function extractPdf(pdfPath: string, outDir: string): Promise<ExtractResult> {
  const py = process.env.PY ?? 'python';
  const { stdout } = await run(py, ['scripts/extract_pdf.py', pdfPath, outDir], { maxBuffer: 1 << 26 });
  const manifest = JSON.parse(stdout.slice(stdout.indexOf('{')));
  return { markdown: await readFile(resolve(manifest.markdown), 'utf8'),
           assets: manifest.assets, pages: manifest.pages };
}
```
Test: hit `execFile` with a stub (`vi.mock('node:child_process')`) asserting args contain the pdf path and that malformed JSON throws. Red: `pnpm vitest run packages/core/src/extract` → 1 failed. Green → 1 passed.
Commit `feat(core): pdf extraction bridge`.

**T1.3 Text normalisation**
File: `packages/core/src/normalize.ts` + test. Pure function `normalizePaper(markdown: string): string` that: drops `References`/`Bibliography` tail, strips `arXiv:xxxx` headers and page-number-only lines, repairs hyphenated line breaks (`in-\nformation` → `information`), collapses 3+ blank lines, and removes running headers by dropping lines that repeat verbatim on ≥3 pages (cheap dedupe pass).
Red test fixture: a markdown string with a fake repeated header `Journal of X · Vol 12` on three "pages" plus a hyphenated break; assert output contains neither.
Commit `feat(core): normalize paper text`.

**T1.4 Chunking for LLM context**
File: `packages/core/src/chunk.ts` + test. `chunkMarkdown(md: string, maxChars = 12000): { heading: string; text: string }[]` — split on `^#{1,3} `, accumulate until `maxChars`, carry the heading forward, never split mid-equation (never break inside a `$$...$$` block). Test asserts every returned chunk ≤ maxChars and that a chunk containing `\frac{a}{b}` keeps it intact.
Commit `feat(core): section chunker`.

**T1.5 Upload endpoint**
Files: `apps/web/app/api/v1/videos/route.ts`, test `apps/web/app/api/v1/videos/route.test.ts`.
```ts
import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function POST(req: Request) {
  const token = req.headers.get('x-auth-token');
  if (token !== process.env.AUTH_TOKEN) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const form = await req.formData();
  const file = form.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'file required' }, { status: 400 });
  if (!file.name.toLowerCase().endsWith('.pdf')) return NextResponse.json({ error: 'pdf only' }, { status: 422 });
  if (file.size > 60 * 1024 * 1024) return NextResponse.json({ error: 'too large (60MB max)' }, { status: 413 });

  const id = randomUUID();
  const dir = path.join(process.env.STORAGE_DIR ?? './storage', 'uploads');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${id}.pdf`), Buffer.from(await file.arrayBuffer()));
  return NextResponse.json({ id, name: file.name }, { status: 201 });
}
```
Test (vitest, no DB): build a `FormData` with a tiny `%PDF-1.4` blob, mock `STORAGE_DIR` to a temp dir, assert 201 and file exists; assert 401 without token.
Red → `1 failed`. Green → `3 passed`. Commit `feat(web): authenticated pdf upload`.

**T1.6 (optional, later) arXiv source path**
File: `packages/core/src/arxiv.ts`. Accept `arxiv:1706.03762` or an `arxiv.org/abs/...` URL → download `https://arxiv.org/e-print/<id>` → untar to `storage/sources/<id>/` → concatenate `*.tex` → that is the markdown (perfect LaTeX fidelity, no OCR loss). Same `extractPdf` return shape with `assets: []`. Gate: mark experimental, off by default.
Commit `feat(core): arxiv e-print ingestion`.

---

### Phase 2 — From paper to script (the LLM layer)

**T2.1 Structured-output LLM wrapper**
File: `packages/core/src/llm.ts` + test.
```ts
import OpenAI from 'openai';
export const llm = new OpenAI();
export async function generateJson<T>(prompt: string, schema: z.ZodType<T>, model = 'gpt-4o'): Promise<T> {
  const res = await llm.chat.completions.create({
    model,
    messages: [{ role: 'user', content: prompt }],
    response_format: { type: 'json_schema', json_schema: { name: 'result', strict: true, schema: zodToJsonSchema(schema) } },
    temperature: 0.2,
  });
  return schema.parse(JSON.parse(res.choices[0]!.message.content!));
}
```
Include a retry (2 attempts, exponential backoff) and a token/cost log line to stderr. `zodToJsonSchema` from `zod-to-json-schema`. Test: mock the OpenAI client, assert it retries once on a 500 and throws on invalid JSON.
Commit `feat(core): structured LLM client`.

**T2.2 LLM response cache (record/replay)**
File: `packages/core/src/llm.cache.ts`. Key = sha256(model + prompt). On `ANIMORA_LLM_CACHE=record`, write `fixtures/llm/<hash>.json`; on `replay`, read it and never call the network. This makes the whole pipeline reproducible and lets tests/CI run with zero API spend. Commit `feat(core): llm record/replay cache`.

**T2.3 Outline step**
Files: `packages/core/src/prompts/outline.md`, `packages/core/src/outline.ts`, test.
Prompt (abridged — full text goes in the file): role = science communicator; input = title + abstract + intro + section headings; output =
```ts
const OutlineSchema = z.object({
  title: z.string(), field: z.string(),
  tldr: z.string().max(200),                      // one-sentence "why should you care"
  sections: z.array(z.object({ heading: z.string(), claim: z.string().max(160),
                               keyTerms: z.array(z.string().max(30)).max(6) })).min(3).max(10),
  glossary: z.array(z.object({ term: z.string(), def: z.string().max(140) })).max(12),
});
```
Model `gpt-4o-mini`, cache on. Test: replay fixture `fixtures/llm/outline-*.json` against a real paper's markdown; assert the returned title is non-empty and `sections.length >= 3`.
Commit `feat(core): outline generation`.

**T2.4 Storyboard step (scenes per section)**
Files: `packages/core/src/prompts/scenes.md`, `packages/core/src/prompts/fewshot.json`, `packages/core/src/scenes.ts`, test.

Prompt contract (this is the most important prompt in the product; spend the tokens here):
- Audience: a smart 16-year-old who has never seen this paper.
- Order: concrete → abstract. Always define a symbol before using it. One idea per scene.
- Every `equation` step's `tex` **must be copied verbatim** from the supplied source text (include the exact LaTeX found in the markdown; the validator will reject anything else).
- Every `figure` must reference an `assetId` from the supplied asset list (id, page, size) — never invent a figure.
- Prefer `point` and `equation` scenes; use `chart` only when the section reports numeric results.
- Finish with a `summary` scene: the three ideas a viewer should retain.
- Max 40 scenes; target 4–7 minutes of speech.

```ts
const SectionScenesSchema = z.object({ scenes: z.array(SceneSchema).min(1).max(8),
                                       glossaryAdditions: z.array(GlossaryTermSchema).max(3) });
export async function storyboardSection(section, ctx: {title, outline, glossary, assets, sourceText}): Promise<SectionScenes>
```
Model `gpt-4o`. Cache on. Test: replay fixture for one section; assert every returned `assetId` exists in `ctx.assets` and every equation `tex` survives the squash-substring check from T4.1 (see below).
Commit `feat(core): section storyboard`.

**T2.5 Voiceover step**
Files: `packages/core/src/prompts/voiceover.md`, `packages/core/src/voiceover.ts`, test.
Input: the section's scenes + their visuals + the source claims. Rules: spoken register ("we", "notice", "here's the trick"), ≤3 sentences, no "as you can see", no undefined jargon, end on a question or a forward hook when the next scene follows. Output `{ voiceovers: [{index: number, text: string}] }`. Model `gpt-4o-mini` (it is a styling task, not a reasoning task). Test: replay; assert each line 8–260 chars and contains no Markdown symbols.
Commit `feat(core): voiceover generation`.

**T2.6 Spec assembly + persistence**
File: `packages/core/src/spec.ts`. `assembleSpec(outline, perSection, meta): VideoSpec` — concatenates scenes in section order, injects a `title` scene first and a `summary` scene last, merges glossaries (dedupe by lowercased term), attaches `sources` from the asset manifest, then `VideoSpecSchema.parse`. Test with fixture inputs; assert scene count and that glossary dedupe worked.
Commit `feat(core): assemble VideoSpec`.

---

### Phase 3 — Grounding, validation, repair

**T3.1 Equation + asset grounding validator**
File: `packages/core/src/validate.ts`, test with deliberately broken fixtures.
```ts
const squash = (s: string) => s.toLowerCase().replace(/\\(?:text|mathrm)\{([^{}]*)\}/g, '$1')
                              .replace(/\s+/g, '').replace(/[$\,{}]/g, '');

export function validateSpec(spec: VideoSpec, ctx: { assets: Asset[]; sourceText: string }):
  { ok: true; spec: VideoSpec } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  VideoSpecSchema.parse(spec);                       // throws -> caught by caller -> repair
  const assetIds = new Set(ctx.assets.map(a => a.id));
  const flat = squash(ctx.sourceText);
  spec.scenes.forEach((s, i) => {
    const at = `scenes[${i}] (${s.kind})`;
    if (s.kind === 'figure' && !assetIds.has(s.assetId)) errors.push(`${at}: unknown assetId ${s.assetId}`);
    if (s.kind === 'equation') s.steps.forEach((st, j) => {
      if (!flat.includes(squash(st.tex))) errors.push(`${at}.steps[${j}]: tex not found in source: ${st.tex.slice(0, 60)}`);
      for (const h of st.highlight) if (!st.tex.includes(h)) errors.push(`${at}.steps[${j}]: highlight "${h}" not in tex`);
    });
  });
  return errors.length ? { ok: false, errors } : { ok: true, spec };
}
```
Red test: a spec referencing `assetId: "fig-99"` and a fabricated `\frac{a}{b}` → expect both errors listed. Green: same command → `Tests  2 passed`.
Commit `feat(core): spec grounding validator`.

**T3.2 Bounded repair pass**
File: `packages/core/src/repair.ts`. `repairSpec(spec, errors, ctx)` → single LLM call that receives only the offending scenes and the errors, and returns corrected scenes (same `SceneSchema`). Loop `for attempt of [1,2]`; if still invalid, **drop** the offending scenes (log it) rather than fail the job. Test: stub LLM returns a valid replacement; assert loop exits and scene count decreased in the drop case.
Commit `feat(core): bounded spec repair`.

**T3.3 Duration guard**
File: `packages/core/src/validate.ts` addition. Estimated seconds = Σ `fallbackFrames(voiceover)/30`; reject spec if > 720 s or < 60 s (return an error the UI shows: "this paper produced a 14-minute video — split it or trim scenes"). Test both bounds. Commit `feat(core): duration guardrails`.

---

### Phase 4 — Timeline + voice

**T4.1 Timeline builder**
File: `packages/core/src/timeline.ts` (code in §5) + test.
Test cases: (a) no audio for any scene → durations equal `fallbackFrames` and `startFrame`s accumulate with the 0.25 s gap; (b) audio clips with `durationMs: 2000` → scene is exactly 60 frames at 30 fps and the second scene starts at frame 68; (c) caption offsets shift by the scene start. Red → Green. Commit `feat(core): audio-driven timeline`.

**T4.2 VTT → SRT + caption parsing**
File: `packages/core/src/captions.ts` + test. `vttToSrt(vtt: string): string` (drop `WEBVTT` header + `NOTE` blocks, convert `00:00.123` → `00:00:00,123`), then `parseSrt(srt)` returning `{startMs, endMs, text}[]`. Test with a real 5-line edge-tts VTT fixture; assert 5 entries and monotonic times. Commit `feat(core): vtt to srt conversion`.

**T4.3 TTS synthesis**
File: `packages/core/src/tts.ts` + test.
```ts
export type Synth = { src: string; durationMs: number; captions: Caption[] };
export async function synthLine(id: string, text: string, dir: string, voice = 'en-US AndrewMultilingualNeural'): Promise<Synth> {
  const mp3 = path.join(dir, `${id}.mp3`), vtt = path.join(dir, `${id}.vtt`);
  await run(process.env.PY ?? 'python', ['-m', 'edge_tts', '--voice', voice, '--rate=+0%',
                                         '--text', text, '--write-media', mp3, '--write-subtitles', vtt]);
  const { stdout } = await run('ffprobe', ['-v','error','-show_entries','format=duration','-of','csv=p=0', mp3]);
  return { src: mp3, durationMs: Math.round(parseFloat(stdout.trim()) * 1000), captions: parseSrt(vttToSrt(readFileSync(vtt,'utf8'))) };
}
```
Install: `.venv/Scripts/pip install edge-tts==6.1.9` → `Successfully installed edge-tts-6.1.9`.
Test: mock `execFile` and `ffprobe`; assert the arg list includes `--write-subtitles`. Integration smoke (run once, not in CI): synthesize one sentence, then `ffprobe` the mp3 and assert duration > 0. Commit `feat(core): per-line tts`.

**T4.4 Voiceover batch**
File: `packages/core/src/voice.ts`. `synthAll(spec, dir): Promise<Record<string, Synth>>` — sequential (edge-tts rate limits), one clip per scene, scene index as key; retry once on failure. Test with mocked `synthLine`: 3 scenes → 3 keys. Commit `feat(core): batch voiceover synthesis`.

---

### Phase 5 — Renderer

**T5.1 Theme + canvas**
Files: `packages/renderer/src/theme.ts`, `src/Root.tsx`, `src/Animora.tsx`, `src/SceneSwitch.tsx`.
`theme.ts`: palette map (`bg: '#0e1116'`, ink `'#f5f7fa'`, accent per palette, muted `'#9aa4b2'`, serif `'Georgia, serif'`, mono `'JetBrains Mono, monospace'`), `pad: 120`, easing presets. Fonts: bundle via Remotion `staticFile('fonts/...')` — download Inter + JetBrains Mono woff2 into `packages/renderer/public/fonts/` (OFL licensed).
`Animora.tsx`:
```tsx
export const Animora: React.FC<{ spec: VideoSpec; timeline: Timeline }> = ({ spec, timeline }) => (
  <AbsoluteFill style={{ background: theme.bg, fontFamily: theme.sans }}>
    {timeline.scenes.map(({ scene, startFrame, durationFrames }, i) => (
      <Sequence key={i} from={startFrame} durationInFrames={durationFrames} layout="none">
        <SceneSwitch scene={scene} index={i} total={timeline.scenes.length} />
        {scene.kind !== 'title' && <LowerThird n={i + 1} total={timeline.scenes.length} />}
      </Sequence>
    ))}
    {timeline.scenes.map((s, i) => s.audioSrc && (
      <Sequence key={`a${i}`} from={s.startFrame} durationInFrames={s.durationFrames} layout="none">
        <Audio src={staticFile(s.audioSrc)} />
      </Sequence>
    ))}
    <Subtitles subtitles={timeline.subtitles} />
  </AbsoluteFill>
);
```
`Root.tsx` uses `calculateMetadata` so `durationInFrames` derives from props (pass the prebuilt timeline in props; no audio probing at render time).
Red: `npx remotion still src/index.ts Animora test.png --frame=0` → missing-module error. Green → PNG written, assert `test -f test.png`.
Commit `feat(renderer): composition + theme + audio/subtitle wiring`.

**T5.2 Title + Point scenes**
Files: `src/scenes/TitleScene.tsx`, `src/scenes/PointScene.tsx`.
Title: heading fades/rises in over 45 frames with a thin accent rule drawing under it (`scaleX` interpolate 0→1).
Point: heading, then each bullet staggers in (opacity 0→1, translateY 12→0) at 12-frame intervals starting at frame 20; a small square bullet marker; max 4 enforced by the schema.
Red: still-frame test helper `renderStill(kind, frame)` — assert the composed frame differs between frame 5 and frame 40 (pixel buffer inequality) for each scene kind. Green → passes.
Commit `feat(renderer): title and point scenes`.

**T5.3 Equation scene (the centrepiece)**
File: `src/scenes/EquationScene.tsx`. Behaviour: steps are revealed one at a time across the first 70 % of the scene; within a step, the whole `tex` is rendered by KaTeX as one block (no symbol morphing in v1 — Remotion cannot morph TeX nodes, so we crossfade 12 frames between consecutive steps); highlighted substrings are wrapped in `<span>` with accent background by splitting `tex` on the `highlight` entries; the `note` line fades in under the active step; a left accent bar tracks the active step.
```tsx
export const EquationScene: React.FC<Props> = ({ scene, startFrame, durationFrames }) => {
  const frame = useCurrentFrame() - startFrame;
  const n = scene.steps.length;
  const reveal = Math.max(1, Math.round(durationFrames * 0.7));
  const per = reveal / Math.max(1, n - 1);
  const idx = Math.min(n - 1, Math.floor(frame / per));
  const local = frame - idx * per;
  const opacity = interpolate(local, [0, 12], [idx === 0 ? 0 : 0.25, 1], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ justifyContent: 'center', padding: 120 }}>
      {scene.heading && <Heading text={scene.heading} />}
      <AnimatedOpacity value={opacity}>
        <TeX tex={scene.steps[idx]!.tex} highlights={scene.steps[idx]!.highlight} />
      </AnimatedOpacity>
      {scene.steps[idx]!.note && <Note text={scene.steps[idx]!.note!} appearAt={per * 0.5} frame={local} />}
      <StepDots count={n} active={idx} />
    </AbsoluteFill>
  );
};
```
`TeX.tsx` uses `katex.renderToString(tex, { throwOnError: false, output: 'html', displayMode: true })` + `dangerouslySetInnerHTML`, importing `katex/dist/katex.min.css` once in `Root.tsx`. `throwOnError: false` means a weird macro degrades to raw text instead of crashing the render — deliberate, logged in dev.
Red: stills at the first and last frame differ; a unit test asserts `idx` clamps at `n-1` when `frame` exceeds `reveal`. Green → pass.
Commit `feat(renderer): progressive equation scene`.

**T5.4 Figure scene**
File: `src/scenes/FigureScene.tsx`. Slow Ken-Burns: if `zoomFrom` is given, the image scales 1.0→1.15 and translates toward that rectangle over the scene; else a gentle 1.0→1.05 centred zoom. Caption slides up in the last 30 frames, semi-transparent scrim behind it for legibility. Assets are passed via `staticFile(asset.path)`. Red/Green with the stills helper. Commit `feat(renderer): figure zoom + caption`.

**T5.5 Chart scene**
File: `src/scenes/ChartScene.tsx` + `src/scenes/chartMath.ts`. Hand-rolled SVG (no chart lib): linear scales, axes with 4 ticks, polyline per series drawn with `strokeDasharray`/`strokeDashoffset` animated by frame, bars growing in height, legend top-right. `chartMath.ts` exports `scaleLinear(domain, range)` and `linePath(points, x, y)` — pure, unit-tested (assert a known path string). Commit `feat(renderer): animated charts`.

**T5.6 Summary scene** — three numbered takeaway cards staggering in, accent numerals. Commit `feat(renderer): summary scene`.

**T5.7 Subtitles**
File: `src/scenes/Subtitles.tsx`. Use `@remotion/subtitles` `<Subtitles>` + `<Caption>`; style: bottom-centre, max-width 60 %, semi-transparent black pill, 40 px Inter. Test: render a 90-frame still sequence with two known captions and assert the frame at caption 1 differs from the frame between captions. Commit `feat(renderer): burned-in subtitles`.

**T5.8 Render entrypoint**
File: `packages/renderer/src/render.ts`.
```ts
export async function renderVideo(jobId: string, spec: VideoSpec, timeline: Timeline, outPath: string): Promise<void> {
  await renderMedia({ composition: 'Animora', serveUrl, outputLocation: outPath,
    inputProps: { spec, timeline }, codec: 'h264', imageFormat: 'jpeg', jpegQuality: 92,
    fps: 30, timeoutInMilliseconds: 1_800_000, onProgress: (p) => report(jobId, p) });
}
```
Build the bundle once (`bundle()`) and reuse; render with `@remotion/renderer` `renderMedia` (in-process, cheaper than the CLI). Also `stills.ts`: `--stills=<frames>` renders PNGs for debugging. Verification command:
`cd packages/renderer && npx remotion render src/index.ts Animora out.mp4 --props=./props.json`
expected `Rendered Animora in 96.2s`, then `ffprobe -v error -show_entries format=duration -of csv=p=0 out.mp4` ≈ the timeline duration (±0.1 s).
Commit `feat(renderer): mp4 render entrypoint`.

---

### Phase 6 — Orchestration + web UI

**T6.1 Pipeline steps**
Files: `packages/core/src/pipeline/extract.ts`, `outline.ts`, `script.ts`, `render-job.ts`, `pipeline/index.ts`. Each exports `async function run(ctx: PipelineCtx): Promise<void>` and calls `ctx.report(stage, pct)` after each unit of work. `PipelineCtx` = `{ videoId, dir, db, report }`. Stage order and percentages are fixed: extracting 5, outlining 15, storyboarding 20–55, validating 60, voicing 65–80, ready 85, rendering 90–99, done 100. Pure step functions are already tested; these modules are thin adapters, so test them with a mocked `ctx` asserting the `report` sequence. Commit `feat(core): pipeline stages`.

**T6.2 Resume/idempotency**
File: `packages/core/src/pipeline/index.ts`. Load the row; skip stages whose artifact already exists on disk or in the DB (`sourceText`, `spec`, `timeline`, `outPath`); on failure set `status='failed'` + `error` and rethrow to BullMQ. Test: run a pipeline twice with a pre-seeded `spec` and assert the storyboard step is not re-invoked. Commit `feat(core): resumable pipeline`.

**T6.3 Queue wiring**
Files: `apps/web/lib/queue.ts` (`new Queue('animora', { connection })`), the upload route enqueues `{videoId}` after saving the file; `apps/worker/src/index.ts` (T0.6) imports `runPipeline`. Verify end-to-end: `pnpm worker` in one terminal prints `worker listening`; `curl -X POST -H "x-auth-token: change-me" -F "file=@test.pdf" localhost:3000/api/v1/videos` → `{"id":"…"}`; worker logs `done <id>`. Commit `feat: enqueue + consume render jobs`.

**T6.4 API: get video, trigger render**
Files: `apps/web/app/api/v1/videos/[id]/route.ts` (GET → row JSON, 404 if missing), `apps/web/app/api/v1/videos/[id]/render/route.ts` (POST → enqueue, only when `status === 'ready'`). zod-validate bodies. Tests with a mocked db. Commit `feat(web): video status + render trigger`.

**T6.5 Upload page**
Files: `apps/web/app/new/page.tsx`, `apps/web/components/UploadForm.tsx`. Drag-and-drop zone (native `input[type=file]` + drag events, no library), client-side PDF/size check, `fetch('/api/v1/videos', {method:'POST', headers:{'x-auth-token':…}})`, then `router.push('/videos/'+id)`. Auth token for local single-user: read from `localStorage`, prompted once and stored; note in README. Commit `feat(web): upload page`.

**T6.6 Status page**
File: `apps/web/app/videos/[id]/page.tsx`. Polls `GET /api/v1/videos/[id]` every 2 s while `status` is not terminal; renders a stepper of the eight stages with the current one highlighted and `pct` bar; on `failed` shows `error` + a Retry button (`POST .../render`); on `ready` shows "Review script →" and "Render video"; on `done` embeds the mp4. Commit `feat(web): job status page`.

**T6.7 Review/editor**
File: `apps/web/app/videos/[id]/edit/page.tsx` + `components/SpecEditor.tsx`. Left: the paper's source text (scrollable, so the user can check claims). Right: one card per scene — kind badge, editable `voiceover` textarea, equation steps shown as KaTeX (read-only, with a Delete button), figure thumbnail, move up/down, delete, add-blank-scene. Save → `PUT /api/v1/videos/[id]/spec` (re-validates server-side via T3.1, returns 422 with the error list rendered inline). This page is the quality lever; do not ship without it. Commit `feat(web): script/storyboard editor`.

**T6.8 Result + library**
Files: `apps/web/app/videos/[id]/page.tsx` (done state: `<video controls src={/api/v1/videos/[id]/file}>`), `apps/web/app/api/v1/videos/[id]/file/route.ts` (streams the mp4 from `storage/out`), `apps/web/app/videos/page.tsx` (table of past jobs). Commit `feat(web): playback + library`.

**T6.9 Layout + landing**
Files: `apps/web/app/layout.tsx` (nav: New / Library), `apps/web/app/page.tsx` (one-screen pitch + "Upload a paper"). Commit `feat(web): shell`.

---

### Phase 7 — Hardening, docs, acceptance

**T7.1 Deterministic end-to-end fixtures**
Files: `packages/core/test/e2e.test.ts`, `fixtures/papers/{attention,chemistry,math}.md`, `fixtures/llm/**` (recorded). Runs extract→outline→storyboard→validate→voiceover→timeline with `ANIMORA_LLM_CACHE=replay` and **no TTS** (fake clips). Asserts: exit status `ready`, spec valid, every equation grounded, timeline duration within ±5 % of Σvoiceover/2.6. Commit `test: deterministic e2e fixtures`.

**T7.2 Manual acceptance script (the real gate)**
Documented in `README.md` as `pnpm smoke`:
1. `pnpm dev` (web :3000) and `pnpm worker` side by side.
2. Upload `fixtures/papers/attention.pdf` (or the arXiv URL) at `/new`.
3. Watch the stepper reach `ready`; open the editor and confirm the equations match the paper.
4. Click Render; wait for `done`.
5. Play the mp4. Pass criteria, written down so nobody argues: equations appear progressively with highlighting; narration and visuals stay in sync (drift < 1 s at the end); every on-screen formula exists in the paper; no orphaned references to deleted figures; subtitles readable at 25 % scale; file < 120 MB for a ≤8 min video.

**T7.3 Ops**
Files: `README.md` (setup, env vars, `pnpm smoke`, troubleshooting table: "stuck at extracting" → check `.venv`; "validation rejected everything" → the paper's LaTeX uses macros KaTeX lacks, enable the arXiv path; "render OOM" → `--concurrency=2`), `scripts/cleanup.sh` (delete `storage/` artifacts older than 30 days, keep rows), `.env.example` comments. Commit `docs: runbook`.

## 7. Testing strategy

- **Unit (vitest, run in CI and pre-commit):** every pure function in `packages/core` — `normalize`, `chunk`, `validateSpec`, `repairSpec`, `buildTimeline`, `vttToSrt`, `scaleLinear`, `linePath`. These carry the correctness burden; the LLM and renderer do not.
- **Component (vitest + jsdom):** the Remotion scene components rendered through `@remotion/player`'s `renderFrames`? No — cheaper: export the pure `idx`/`opacity` maths from each scene and unit-test that, and use still-renders only in the manual acceptance script. Keeps CI fast and deterministic.
- **API (vitest):** route handlers called directly with constructed `Request`s; db and queue mocked. 401/400/413/422 paths covered.
- **E2E:** T7.1 (offline, replayed LLM) + T7.2 (manual, live).
- **Explicitly not tested:** LLM prose quality and visual aesthetics — those are judged by the human in T7.2 and iterated on.

## 8. Cost and performance budget

| Item | Estimate |
|---|---|
| LLM, 15-page paper (all passes) | ~$0.60–1.20 (gpt-4o-mini outline/voiceover, gpt-4o storyboard) |
| TTS | $0 (edge-tts) |
| Render, 6 min @1080p30 | ~4–10 min wall clock, ~2–4 GB RAM (headless Chromium) |
| Storage | ~80 MB per finished video |
| Target ceiling | ≤ $1.50 and ≤ 15 min wall clock per paper |

Mitigations already baked in: LLM cache/replay, storyboard limited to ≤40 scenes, single-user queue with concurrency 1, `jpegQuality: 92`.

## 9. Risks, tradeoffs, open questions

**Risks**
1. **Pedagogical quality is the real risk, not the plumbing.** An LLM storyboard of a real paper can be superficially plausible and conceptually flat. Mitigation: the mandatory review/edit step (T6.7), the outline's `tldr`/`claim` structure that forces a point per section, and the glossary that keeps terminology consistent. If quality is still poor, the fix is prompt + few-shot investment in `prompts/scenes.md`, not new architecture.
2. **Equation fidelity.** KaTeX supports a subset of LaTeX; papers routinely use `\DeclareMathOperator`, `\substack`, `align*`. Mitigation: `throwOnError:false` degrades gracefully; heavy-math papers should use the arXiv-source path (T1.6) and, if still insufficient, a rendered crop of the original PDF equation inserted as a `figure` scene (accepted fallback, noted in the plan rather than hidden).
3. **Renderer flakiness/cost.** Headless Chromium is the single most failure-prone component. Mitigation: in-process `renderMedia` with a 30-minute timeout, per-stage checkpoints so a render retry does not redo the LLM work, and the stills debug path.
4. **Copyright.** Paper text and figures are usually copyrighted; producing derivative videos publicly needs a policy. Out of scope for v0.1 (private, single-user), but it must be settled before any sharing feature.
5. **Scope creep.** Multi-user accounts, payments, vertical video, YouTube publishing, batch uploads — all defer. Each is a Phase-8 item.

**Tradeoffs accepted**
- Remotion over Manim: less math-native fidelity, far less operational complexity, one language, and a free in-app preview. Manim becomes an adapter behind the same `Scene` union if a paper demands it.
- Semi-automatic over fully automatic: a human edits the script. This is the correct product decision for quality, and it also turns the app into a tool rather than a black box.
- Local disk over object storage: fine for one user; the `Storage` port keeps the migration cheap.
- OpenAI over local models: simplest structured-output story; the wrapper keeps it swappable.

**Open questions (answer before Phase 2 starts; defaults in brackets)**
1. Single user or multi-user from day one? *(single)*
2. OpenAI API key available, or should the default be Azure OpenAI / Anthropic? *(OpenAI)*
3. Target platforms: YouTube landscape only, or also 9:16 Shorts/Reels? *(landscape; aspect is a flag)*
4. Papers in languages other than English? *(English only for v1 — voiceover and prompts assume it)*
5. Should the finished video be publicly shareable (link) or download-only? *(download-only)*

## 10. Suggested execution order (if parallelised)

Critical path, strictly sequential: T0.1 → T0.3 → T3.1 → T2.1 → T2.3 → T2.4 → T5.3 → T4.1 → T4.3 → T6.1 → T7.2.
Parallelisable once T0.1 lands: web scaffold (T0.2, T6.5) ∥ renderer scaffold (T0.5, T5.1) ∥ db (T0.4).
Everything in Phase 6 after T6.1 depends on the pipeline existing, but the pages can be built against mocked API responses.
