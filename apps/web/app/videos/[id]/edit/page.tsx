import { notFound } from 'next/navigation';
import { api } from '@/lib/api';
import { SpecEditor } from '@/components/SpecEditor';

export const dynamic = 'force-dynamic';

export default async function EditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    await api.get(id);
  } catch {
    notFound();
  }
  return (
    <div>
      <p>
        <a href={`/videos/${id}`}>← Back to video</a>
      </p>
      <SpecEditor id={id} />
    </div>
  );
}
