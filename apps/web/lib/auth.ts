/** Single-user guard: every API route must present the shared token. */
export function authorized(req: Request): boolean {
  return req.headers.get('x-auth-token') === (process.env.AUTH_TOKEN ?? 'change-me');
}

export function unauthorized() {
  return Response.json({ error: 'unauthorized' }, { status: 401 });
}
