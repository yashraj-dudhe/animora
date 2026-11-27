import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { createVideo, enqueueJob } from '@animora/db/store';
import { videos } from '@animora/db/schema';
import { authorized, unauthorized } from '@/lib/auth';
import { downloadArxivSource } from '@animora/core/arxiv';
import { normalizePaper } from '@animora/core/normalize';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 60 * 1024 * 1024;

export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();

  const form = await req.formData();

  // Alternative input: an arXiv reference, whose LaTeX source gives clean maths.
  const arxiv = form.get('arxiv');
  if (typeof arxiv === 'string' && arxiv.trim()) {
    const id = randomUUID();
    const { markdown, id: paperId } = await downloadArxivSource(arxiv);
    createVideo({ id, name: `${paperId}.tex`, sourcePath: null });
    db.update(videos)
      .set({ sourceText: normalizePaper(markdown), stage: 'extracting', pct: 10 })
      .where(eq(videos.id, id))
      .run();
    enqueueJob(id, 'script');
    return Response.json({ id, name: `${paperId} (arXiv source)` }, { status: 201 });
  }

  const file = form.get('file');
  if (!(file instanceof File)) return Response.json({ error: 'file is required' }, { status: 400 });
  if (!file.name.toLowerCase().endsWith('.pdf')) {
    return Response.json({ error: 'only PDF files are supported' }, { status: 422 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: 'file is too large (60 MB max)' }, { status: 413 });
  }

  const id = randomUUID();
  const dir = path.join(process.env.STORAGE_DIR ?? './storage', 'uploads');
  await mkdir(dir, { recursive: true });
  const sourcePath = path.join(dir, `${id}.pdf`);
  await writeFile(sourcePath, Buffer.from(await file.arrayBuffer()));

  createVideo({ id, name: file.name, sourcePath });
  enqueueJob(id, 'script');

  return Response.json({ id, name: file.name }, { status: 201 });
}

export async function GET() {
  if (!authorized(new Request('http://local'))) return unauthorized();
  const rows = db.select().from(videos).orderBy(desc(videos.createdAt)).all();
  return Response.json(rows);
}
