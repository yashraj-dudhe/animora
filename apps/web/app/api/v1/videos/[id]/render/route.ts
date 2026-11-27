import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { videos } from '@animora/db/schema';
import { enqueueJob } from '@animora/db/store';
import { authorized, unauthorized } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** Queue the render job. Only valid once a script has been approved. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!authorized(req)) return unauthorized();
  const { id } = await params;

  const row = db.select().from(videos).where(eq(videos.id, id)).get();
  if (!row) return Response.json({ error: 'not found' }, { status: 404 });
  if (!row.spec || !row.audio) {
    return Response.json({ error: 'the script is not ready to render yet' }, { status: 409 });
  }

  db.update(videos).set({ status: 'rendering', stage: 'queued', pct: 86 }).where(eq(videos.id, id)).run();
  enqueueJob(id, 'render');
  return Response.json({ ok: true, queued: 'render' });
}
