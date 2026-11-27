import Link from 'next/link';
import { notFound } from 'next/navigation';
import { api } from '@/lib/api';
import { StatusPoller } from '../../../components/StatusPoller';

export const dynamic = 'force-dynamic';

export default async function VideoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let row: Awaited<ReturnType<typeof api.get>>;
  try {
    row = await api.get(id);
  } catch {
    notFound();
  }

  const scenes = (row.spec as { scenes?: unknown[] } | null)?.scenes?.length ?? 0;

  return (
    <div>
      <p>
        <Link href="/videos">← Library</Link>
      </p>
      <h1 style={{ fontFamily: 'Georgia, serif', marginBottom: 4 }}>{row.name ?? row.id}</h1>
      <p className="muted mono">{scenes} scenes</p>
      <StatusPoller id={row.id} />
    </div>
  );
}
