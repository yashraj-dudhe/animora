import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { api } from '@/lib/api';
import { authorized, unauthorized } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 60 * 1024 * 1024;

export async function GET() {
  try {
    return Response.json(await api.list());
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}

/** Upload a PDF (or hand an arXiv reference) and queue the scripting job. */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();

  const form = await req.formData();
  const arxiv = form.get('arxiv');

  if (typeof arxiv === 'string' && arxiv.trim()) {
    try {
      return Response.json(await api.createFromArxiv(arxiv.trim()), { status: 201 });
    } catch (err) {
      return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
    }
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

  try {
    return Response.json(await api.createFromSource(file.name, sourcePath), { status: 201 });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
