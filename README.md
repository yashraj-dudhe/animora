# Animora

Turn a research paper into a short, narrated explainer video — 3Blue1Brown-style
progressive equation builds, not VFX.

Upload a PDF (or paste an arXiv reference), and Animora extracts the text,
equations and figures, writes a storyboard, checks every on-screen formula against
the paper, records narration, then renders a 1080p mp4. You can read and edit the
script before anything renders.

## Quick start

```bash
pnpm install
python -m venv .venv
.venv/Scripts/pip install -r scripts/requirements.txt   # Windows
cp .env.example .env.local                              # then edit AUTH_TOKEN / LLM_API_KEY

pnpm dev        # web app on http://localhost:3000
pnpm worker     # queue consumer + local data API on :4100
```

Open http://localhost:3000, upload a paper, wait for the status page to reach
**Ready**, review the script, then click **Render video**.

## What is where

```
packages/core      scene DSL (zod), validation, timeline, captions, TTS, prompts,
                   offline script writer, arXiv LaTeX import, pipeline + render jobs
packages/db        SQLite schema (drizzle) and the job queue
packages/renderer  Remotion composition: one component per scene kind
apps/web           Next.js UI + thin API routes (auth + proxy to the worker)
apps/worker        single writer: owns SQLite, serves :4100, runs the pipeline
scripts/           extract_pdf.py (PDF -> markdown + figures), speak.ps1 (offline TTS)
```

The worker is the only process that touches SQLite. The web app talks to it over
`WORKER_URL`; that keeps native modules out of the Next bundle and makes
concurrent writes impossible.

## Two ways to feed a paper

| Input | Equations | Figures |
|---|---|---|
| PDF upload | whatever the converter recovers (`$$…$$`, inline `$…$`, or flattened "picture text" blocks) | extracted as PNGs, referenced by `assetId` |
| arXiv reference | full LaTeX source, so fractions/sums/matrices survive | none |

Math-heavy papers should use the arXiv path whenever one exists.

## Grounding guarantees

- Every equation step must appear in the extracted source text (normalised for
  whitespace, case, HTML tags and `\text{}` wrappers). Anything else is dropped.
- Every figure must reference a figure actually extracted from the PDF.
- A spec below 60 s or above 12 min is rejected.

## Configuration (.env.local)

| Variable | Default | Meaning |
|---|---|---|
| `AUTH_TOKEN` | `change-me` | shared secret; sent as `x-auth-token` by the browser |
| `LLM_API_KEY` | _(empty)_ | without it the grounded offline script writer runs |
| `LLM_BASE_URL` / `LLM_MODEL` | OpenAI | any OpenAI-compatible endpoint works (Azure, Ollama, LM Studio) |
| `ANIMORA_LLM_CACHE` | `record` | `replay` makes runs deterministic and free |
| `WORKER_URL` / `WORKER_PORT` | `127.0.0.1:4100` | where the web app reaches the worker |
| `DB_FILE` / `STORAGE_DIR` | `./storage/...` | SQLite file and artifact root |
| `PY` | auto-detect `.venv` | Python used for extraction and TTS |
| `TTS_PROVIDER` | auto | `sapi` forces the offline Windows voice (used automatically when edge-tts is blocked) |
| `RENDER_*` | 1920×1080@24 | canvas size and frame rate (24 fps is ~20% cheaper than 30) |
| `RENDER_CONCURRENCY` | `6` | parallel Chrome instances; raise on a bigger machine, lower if RAM-bound |
| `RENDER_CRF` | `23` | x264 quality; lower is prettier but much slower to encode |

## Troubleshooting

- **Library says the worker is not reachable** — `pnpm worker` is not running, or
  something else already holds port 4100 (the worker exits loudly instead of
  stealing jobs).
- **Stuck at "Extracting"** — check `.venv` exists and `PY` points at it.
- **Narration fails / sounds robotic** — edge-tts was blocked; the Windows speech
  API is used automatically. Set `TTS_VOICE` for edge-tts or `TTS_PROVIDER=sapi`.
- **Validation drops many scenes** — the paper's maths uses macros KaTeX cannot
  render, or the conversion lost structure; try the arXiv source path.
- **Render is slow** — 1080p30 is the default; lower `RENDER_FPS`/`RENDER_WIDTH`
  for iteration, and remember each render re-renders the whole video.

## Tests

```bash
pnpm -r test          # unit tests across core, db, renderer, web
pnpm -r typecheck
tsx scripts/demo-props.ts storage/test/att storage/test/props.json "Title"
# still frames are cheap; absolute paths are required because pnpm sets the
# script's cwd to the package directory
pnpm --filter @animora/renderer render "$(pwd)/storage/test/props.json" "$(pwd)/out.png" --still=60
```

## Known limits (v0.1)

- A full 1080p30 render is CPU-bound: roughly 20 minutes for a 5–6 minute video
  on a laptop-class CPU. Iterate with `RENDER_FPS`/`RENDER_WIDTH` lowered.
- The model ignores scene-count guidance occasionally; the pipeline clamps to the
  schema limits rather than failing.
- Repair pass at the validation stage costs one extra model call per run (~2–4 min)
  when grounding problems are found. Set `ANIMORA_LLM_CACHE=replay` to make runs
  deterministic and free once a cache exists.
