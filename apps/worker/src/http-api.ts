import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { db } from '@animora/db/client';
import { videos } from '@animora/db/schema';
import { createVideo, enqueueJob, finishJob, claimNextJob, store } from '@animora/db/store';
import { runPipeline } from '@animora/core/pipeline';
import { renderJob } from '@animora/core/render-job';
import { downloadArxivSource } from '@animora/core/arxiv';
import { saveFigures } from '@animora/core/figures';
import { normalizePaper } from '@animora/core/normalize';
import { validateSpec } from '@animora/core/validate';
import { VideoSpecSchema } from '@animora/core/schema/video';

/** The single writer in the system: this process owns SQLite and the queue. */

const PORT = Number(process.env.WORKER_PORT ?? 4100);
const STORAGE = () => path.resolve(process.env.STORAGE_DIR ?? './storage');

function json(res: ServerResponse, code: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(code, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) });
  res.end(text);
}

function readBody(req: IncomingMessage, limit = 1 << 20): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function streamFile(res: ServerResponse, file: string, type: string): void {
  const buf = readFileSync(file);
  res.writeHead(200, { 'content-type': type, 'content-length': buf.length, 'cache-control': 'no-store' });
  res.end(buf);
}

const report = (videoId: string) => async (stage: string, pct: number) => {
  // Keep status and stage in step so the UI never reads "queued" while the
  // model is busy.
  await store.patch(videoId, { stage, pct, status: stage });
};

async function handleJob(jobId: string, kind: string, videoId: string): Promise<void> {
  try {
    if (kind === 'script') await runPipeline({ videoId, store, report: report(videoId) });
    else if (kind === 'render') await renderJob({ videoId, store, report: report(videoId) });
    else throw new Error(`unknown job kind: ${kind}`);
    finishJob(jobId);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await store.patch(videoId, { status: 'failed', stage: 'failed', error: message.slice(0, 800) });
    finishJob(jobId, message);
    console.error(`[job ${jobId}] failed: ${message}`);
  }
}

export function startServer() {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
      const parts = url.pathname.split('/').filter(Boolean); // ["videos", ":id", ...]

      if (req.method === 'GET' && url.pathname === '/health') return json(res, 200, { ok: true });

      if (req.method === 'GET' && url.pathname === '/media') {
        const target = url.searchParams.get('path');
        if (!target) return json(res, 400, { error: 'path is required' });
        const resolved = path.resolve(target);
        if (!resolved.startsWith(STORAGE())) return json(res, 403, { error: 'forbidden' });
        if (!existsSync(resolved)) return json(res, 404, { error: 'not found' });
        const ext = path.extname(resolved).toLowerCase();
        const type = ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'application/octet-stream';
        return streamFile(res, resolved, type);
      }

      if (!parts.length || parts[0] !== 'videos') return json(res, 404, { error: 'not found' });

      // ---- collection ----
      if (parts.length === 1) {
        if (req.method === 'GET') {
          const rows = db.select().from(videos).all();
          return json(res, 200, rows);
        }
        if (req.method === 'POST') {
          const body = JSON.parse(await readBody(req)) as { name?: string; sourcePath?: string; arxiv?: string };
          const id = crypto.randomUUID();

          if (body.arxiv) {
            const { markdown, id: paperId, figures } = await downloadArxivSource(body.arxiv);
            createVideo({ id, name: `${paperId}.tex`, sourcePath: null });
            const assets = await saveFigures(figures, id);
            db.update(videos)
              .set({ sourceText: normalizePaper(markdown), assets, stage: 'extracting', pct: 10 })
              .where(eq(videos.id, id))
              .run();
            enqueueJob(id, 'script');
            return json(res, 201, { id, name: `${paperId} (arXiv source)`, figures: assets.length });
          }

          if (!body.sourcePath) return json(res, 400, { error: 'sourcePath or arxiv is required' });
          createVideo({ id, name: body.name ?? 'untitled.pdf', sourcePath: body.sourcePath });
          enqueueJob(id, 'script');
          return json(res, 201, { id, name: body.name ?? 'untitled.pdf' });
        }
        return json(res, 405, { error: 'method not allowed' });
      }

      // ---- single video ----
      const id = decodeURIComponent(parts[1]!);
      const row = db.select().from(videos).where(eq(videos.id, id)).get();
      const action = parts[2];

      if (!row && req.method !== 'POST') return json(res, 404, { error: 'not found' });

      if (action === 'file' && req.method === 'GET') {
        if (!row?.outPath || !existsSync(row.outPath)) return json(res, 404, { error: 'no video yet' });
        return streamFile(res, row.outPath, 'video/mp4');
      }

      if (action === 'render' && req.method === 'POST') {
        if (!row?.spec || !row.audio) return json(res, 409, { error: 'the script is not ready to render yet' });
        db.update(videos).set({ status: 'rendering', stage: 'queued', pct: 86 }).where(eq(videos.id, id)).run();
        enqueueJob(id, 'render');
        return json(res, 200, { ok: true, queued: 'render' });
      }

      if (action === 'spec' && req.method === 'PUT') {
        const parsed = VideoSpecSchema.safeParse(JSON.parse(await readBody(req)));
        if (!parsed.success) {
          return json(res, 422, {
            error: 'schema violation',
            issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
          });
        }
        const verdict = validateSpec(parsed.data, { assets: row!.assets, sourceText: row!.sourceText ?? '' });
        if (!verdict.ok) return json(res, 422, { error: 'storyboard is not grounded in the paper', issues: verdict.errors });
        db.update(videos)
          .set({ spec: verdict.spec, audio: null, status: 'voicing', stage: 'voicing', pct: 60, outPath: null })
          .where(eq(videos.id, id))
          .run();
        enqueueJob(id, 'script');
        return json(res, 200, { ok: true, scenes: verdict.spec.scenes.length });
      }

      if (req.method === 'DELETE') {
        db.delete(videos).where(eq(videos.id, id)).run();
        return json(res, 200, { ok: true });
      }

      if (req.method === 'GET') return json(res, 200, row);
      return json(res, 405, { error: 'method not allowed' });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[api]', message);
      return json(res, 500, { error: message });
    }
  });

  server.on('error', (err) => {
    // A second worker must fail loudly rather than silently steal queue jobs.
    console.error(`worker api could not bind port ${PORT}: ${err.message}`);
    process.exit(1);
  });
  server.listen(PORT, '127.0.0.1', () => console.log(`worker api listening on http://127.0.0.1:${PORT}`));
  return server;
}
