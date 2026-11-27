const BASE = process.env.WORKER_URL ?? 'http://127.0.0.1:4100';

export const dynamic = 'force-dynamic';

/** Stream the rendered mp4 from the worker. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const res = await fetch(`${BASE}/videos/${encodeURIComponent(id)}/file`);
    const type = res.headers.get('content-type') ?? 'video/mp4';
    return new Response(res.body, { status: res.status, headers: { 'content-type': type } });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
