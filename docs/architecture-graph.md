# Animora architecture

Runtime flow: browser -> web routes -> worker HTTP API -> core pipeline -> render job -> Remotion.

```mermaid
flowchart TD
  subgraph WEB["apps/web - Next.js UI"]
    W_UI["/new, /videos, /videos/[id] pages"]
    W_CLIENT["lib/clientAuth.ts + lib/api.ts"]
    W_API["app/api/v1 routes"]
  end
  subgraph WORKER["apps/worker - owns SQLite + queue"]
    WK_API["http-api.ts"]
    WK_LOOP["index.ts claim/execute loop"]
  end
  subgraph CORE["packages/core - generation pipeline"]
    CO_ARX["arxiv.ts + figures.ts ingest"]
    CO_CHUNK["chunk.ts sections"]
    CO_PLAN["prompts: outline -> storyboard"]
    CO_SPEC["spec.ts normalizeSpec"]
    CO_VAL["validate.ts grounding"]
    CO_TTS["tts.ts edge-tts + cache"]
    CO_TL["timeline.ts beat timing"]
    RE_JOB["render-job.ts render payload"]
  end
  subgraph DB["packages/db"]
    DB_STORE["store.ts claim/patch/recover"]
    DB_SCHEMA["schema.ts videos + jobs"]
  end
  subgraph RENDER["packages/renderer - Remotion"]
    RE_CLI["cli.ts renderMedia"]
    RE_ROOT["Root.tsx composition 1920x1080 @24fps"]
    RE_SCENE["scenes: Title Point Equation Figure Chart"]
  end

  W_UI --> W_CLIENT --> W_API --> WK_API --> WK_LOOP
  WK_LOOP --> DB_STORE
  WK_LOOP --> CO_ARX
  CO_ARX --> CO_CHUNK --> CO_PLAN --> CO_SPEC --> CO_VAL --> CO_TTS --> CO_TL --> RE_JOB
  WK_LOOP --> RE_JOB
  RE_JOB --> RE_CLI --> RE_ROOT --> RE_SCENE
  DB_STORE --> DB_SCHEMA
```
