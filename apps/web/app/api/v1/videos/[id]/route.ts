import { api } from '@/lib/api';
import { authorized, unauthorized } from '@/lib/auth';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  try {
    return Response.json(await api.get(id));
  } catch (err) {
    const status = err instanceof Error && /not found/i.test(err.message) ? 404 : 502;
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status });
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  if (!authorized(req)) return unauthorized();
  const { id } = await params;
  try {
    return Response.json(await api.remove(id));
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
