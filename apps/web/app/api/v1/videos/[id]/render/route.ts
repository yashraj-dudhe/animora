import { api } from '@/lib/api';
import { authorized, unauthorized } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!authorized(req)) return unauthorized();
  const { id } = await params;
  try {
    return Response.json(await api.enqueueRender(id));
  } catch (err) {
    const status = (err as { status?: number }).status ?? 502;
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status });
  }
}
