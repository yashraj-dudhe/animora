import { eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { videos } from '@animora/db/schema';
import { SpecEditor } from '@/components/SpecEditor';

export const dynamic = 'force-dynamic';

export default async function EditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = db.select().from(videos).where(eq(videos.id, id)).get();
  if (!row) notFound();
  return (
    <div>
      <p>
        <a href={`/videos/${id}`}>← Back to video</a>
      </p>
      <SpecEditor id={id} />
    </div>
  );
}
