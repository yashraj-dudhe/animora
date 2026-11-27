import { existsSync, readFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { videos } from '@animora/db/schema';

export const dynamic = 'force-dynamic';

/** Stream the rendered mp4. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = db.select().from(videos).where(eq(videos.id, id)).get();
  if (!row?.outPath || !existsSync(row.outPath)) {
    return Response.json({ error: 'no video yet' }, { status: 404 });
  }
  const buf = readFileSync(row.outPath);
  return new Response(new Uint8Array(buf), {
    headers: {
      'content-type': 'video/mp4',
      'content-length': String(buf.length),
      'cache-control': 'no-store',
    },
  });
}
