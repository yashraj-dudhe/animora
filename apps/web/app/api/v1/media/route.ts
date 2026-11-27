const BASE = process.env.WORKER_URL ?? 'http://127.0.0.1:4100';

export const dynamic = 'force-dynamic';

/** Serve an extracted figure from storage (the worker enforces the containment check). */
export async function GET(req: Request) {
  const url = `${BASE}/media${new URL(req.url).search}`;
  try {
    const res = await fetch(url);
    const type = res.headers.get('content-type') ?? 'application/octet-stream';
    return new Response(res.body, { status: res.status, headers: { 'content-type': type } });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
