import { api } from '@/lib/api';
import { ApiError } from '@/lib/api';
import { authorized, unauthorized } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!authorized(req)) return unauthorized();
  const { id } = await params;

  let spec: unknown;
  try {
    spec = ((await req.json()) as { spec?: unknown }).spec;
  } catch {
    return Response.json({ error: 'invalid JSON body' }, { status: 400 });
  }

  try {
    return Response.json(await api.saveSpec(id, spec));
  } catch (err) {
    if (err instanceof ApiError) {
      return Response.json({ error: err.message, issues: err.issues }, { status: err.status });
    }
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
