import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { videos } from '@animora/db/schema';
import { enqueueJob } from '@animora/db/store';
import { authorized, unauthorized } from '@/lib/auth';
import { validateSpec } from '@animora/core/validate';
import { VideoSpecSchema } from '@animora/core/schema/video';

export const dynamic = 'force-dynamic';

/**
 * Save an edited storyboard. Re-validates against the paper before storing;
 * narration is re-synthesised because the voiceover text may have changed.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!authorized(req)) return unauthorized();
  const { id } = await params;

  const row = db.select().from(videos).where(eq(videos.id, id)).get();
  if (!row) return Response.json({ error: 'not found' }, { status: 404 });

  const body = (await req.json()) as { spec?: unknown };
  if (!body.spec) return Response.json({ error: 'spec is required' }, { status: 400 });

  const parsed = VideoSpecSchema.safeParse(body.spec);
  if (!parsed.success) {
    return Response.json(
      { error: 'schema violation', issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) },
      { status: 422 },
    );
  }

  const verdict = validateSpec(parsed.data, { assets: row.assets, sourceText: row.sourceText ?? '' });
  if (!verdict.ok) {
    return Response.json({ error: 'storyboard is not grounded in the paper', issues: verdict.errors }, { status: 422 });
  }

  db.update(videos)
    .set({ spec: verdict.spec, audio: null, status: 'voicing', stage: 'voicing', pct: 60, outPath: null })
    .where(eq(videos.id, id))
    .run();
  enqueueJob(id, 'script');

  return Response.json({ ok: true, scenes: verdict.spec.scenes.length });
}
