import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { videos } from '@animora/db/schema';
import { authorized, unauthorized } from '@/lib/auth';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const row = db.select().from(videos).where(eq(videos.id, id)).get();
  if (!row) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json(row);
}

export async function DELETE(_req: Request, { params }: Ctx) {
  if (!authorized(new Request('http://local'))) return unauthorized();
  const { id } = await params;
  db.delete(videos).where(eq(videos.id, id)).run();
  return Response.json({ ok: true });
}
