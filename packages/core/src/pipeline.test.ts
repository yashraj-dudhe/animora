import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

vi.mock('./extract.js', () => ({ extractPdf: vi.fn(), storagePath: (...p: string[]) => `/tmp/${p.join('/')}` }));
vi.mock('./tts.js', () => ({ synthLine: vi.fn() }));

import { extractPdf } from './extract.js';
import { synthLine } from './tts.js';
import { runPipeline } from './pipeline.js';
import type { VideoRecord, VideoStore } from './store.js';

let pdfPath: string;
let tmp: string;

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'animora-pipe-'));
  pdfPath = join(tmp, 'widgets.pdf');
  writeFileSync(pdfPath, '%PDF-1.4\n');
});

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

const MD = `# Widgets

## Introduction

Widgets are small machines that convert heat into motion, and they have been studied for decades in closed laboratories.

## Method

We measure efficiency at three temperatures. The relation is $$E = \\eta \\, k T$$ where eta couples the two sides.

## Results

The best widget reached ninety one percent efficiency, exceeding all previous records by a wide margin.

## Discussion

This result matters because earlier designs were limited by thermal losses that engineers had assumed were unavoidable, and the new geometry avoids those losses entirely by channelling heat through a structured lattice rather than a solid block.

## Conclusion

The authors argue that the same construction principle should transfer to larger machines, and they outline a series of experiments that would test the approach at industrial scale under realistic operating conditions.

# References

[1] Someone, 2020.
`;

function makeStore(over: Partial<VideoRecord> = {}) {
  const state: { current: VideoRecord } = {
    current: {
      id: 'v1',
      status: 'queued',
      stage: 'queued',
      pct: 0,
      error: null,
      name: 'widgets.pdf',
      sourcePath: pdfPath,
      sourceText: null,
      assets: [],
      spec: null,
      audio: null,
      timeline: null,
      outPath: null,
      ...over,
    },
  };
  const store: VideoStore = {
    get: async () => state.current,
    patch: async (_id, f) => {
      state.current = { ...state.current, ...f };
    },
  };
  return { store, state };
}

const mockedExtract = vi.mocked(extractPdf);
const mockedSynth = vi.mocked(synthLine);

beforeEach(() => {
  delete process.env.LLM_API_KEY;
  vi.clearAllMocks();
  mockedExtract.mockResolvedValue({ markdown: MD, assets: [], pages: 5, title: '' });
  mockedSynth.mockImplementation(async (id) => ({
    src: `/tmp/${id}.mp3`,
    durationMs: 1200,
    captions: [{ startMs: 0, endMs: 1200, text: 'hello' }],
    engine: 'sapi' as const,
  }));
});

describe('runPipeline', () => {
  it('extracts, scripts, validates and voices a paper end to end', async () => {
    const { store, state } = makeStore();
    const stages: string[] = [];
    await runPipeline({ videoId: 'v1', store, report: (s) => void stages.push(s) });

    expect(mockedExtract).toHaveBeenCalledTimes(1);
    expect(state.current.status).toBe('ready');
    expect(state.current.spec?.scenes.length).toBeGreaterThanOrEqual(3);
    expect(Object.keys(state.current.audio ?? {}).length).toBe(state.current.spec!.scenes.length);
    expect(stages[0]).toBe('extracting');
    expect(stages).toContain('voicing');
    expect(stages[stages.length - 1]).toBe('ready');
  });

  it('skips extraction when the text is already stored (resume)', async () => {
    const { store, state } = makeStore({ sourceText: MD });
    await runPipeline({ videoId: 'v1', store, report: () => {} });

    expect(mockedExtract).not.toHaveBeenCalled();
    expect(state.current.status).toBe('ready');
  }, 20_000);

  it('produces a spec whose equations are grounded in the source', async () => {
    const { store, state } = makeStore({ sourceText: MD });
    await runPipeline({ videoId: 'v1', store, report: () => {} });
    const spec = state.current.spec!;
    expect(spec.scenes.some((s) => s.kind === 'equation')).toBe(true);
    const eq = spec.scenes.find((s) => s.kind === 'equation');
    if (eq?.kind !== 'equation') throw new Error('expected an equation scene');
    for (const step of eq.steps) expect(MD).toContain(step.tex);
  });

  it('throws when the source PDF is missing', async () => {
    const { store } = makeStore({ sourceText: null, sourcePath: '/tmp/does-not-exist.pdf' });
    await expect(runPipeline({ videoId: 'v1', store, report: () => {} })).rejects.toThrow(/missing/i);
  });
});
