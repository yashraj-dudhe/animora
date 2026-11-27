import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const dynamic = 'force-dynamic';

/** Serve extracted figures from inside the storage directory only. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const target = url.searchParams.get('path');
  if (!target) return Response.json({ error: 'path is required' }, { status: 400 });

  const root = path.resolve(process.env.STORAGE_DIR ?? './storage');
  const resolved = path.resolve(target);
  if (!resolved.startsWith(root)) return Response.json({ error: 'forbidden' }, { status: 403 });
  if (!existsSync(resolved)) return Response.json({ error: 'not found' }, { status: 404 });

  const buf = readFileSync(resolved);
  const ext = path.extname(resolved).toLowerCase();
  const type = ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'application/octet-stream';
  return new Response(new Uint8Array(buf), { headers: { 'content-type': type, 'cache-control': 'no-store' } });
}
