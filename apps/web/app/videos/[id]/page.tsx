import { eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { videos } from '@animora/db/schema';
import { StatusPoller } from '@/components/StatusPoller';

export const dynamic = 'force-dynamic';

export default async function VideoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = db.select().from(videos).where(eq(videos.id, id)).get();
  if (!row) notFound();

  return (
    <div>
      <p>
        <a href="/videos">← Library</a>
      </p>
      <h1 style={{ fontFamily: 'Georgia, serif', marginBottom: 4 }}>{row.name ?? row.id}</h1>
      <p className="muted mono">{(row.spec as { scenes?: unknown[] } | null)?.scenes?.length ?? 0} scenes</p>
      <StatusPoller id={row.id} />
    </div>
  );
}
