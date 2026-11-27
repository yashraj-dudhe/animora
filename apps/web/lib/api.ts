/**
 * Client for the worker's local data API. The web app never opens SQLite
 * itself — the worker process is the only writer, which keeps native modules
 * out of the Next.js bundle and makes concurrent writes impossible.
 */

const BASE = process.env.WORKER_URL ?? 'http://127.0.0.1:4100';

export type VideoRow = {
  id: string;
  status: string;
  stage: string;
  pct: number;
  error: string | null;
  name: string | null;
  sourcePath: string | null;
  sourceText: string | null;
  assets: { id: string; path: string; page: number; width: number; height: number }[];
  spec: unknown;
  audio: unknown;
  timeline: unknown;
  outPath: string | null;
  createdAt: string | number;
  updatedAt: string | number;
};

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, init);
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) {
    const err = body as { error?: string; issues?: string[] } | null;
    throw new ApiError(res.status, err?.error ?? `worker returned ${res.status}`, err?.issues ?? []);
  }
  return body as T;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public issues: string[] = [],
  ) {
    super(message);
  }
}

export const api = {
  list: () => call<VideoRow[]>('/videos'),
  get: (id: string) => call<VideoRow>(`/videos/${encodeURIComponent(id)}`),
  remove: (id: string) => call<{ ok: boolean }>(`/videos/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  enqueueRender: (id: string) =>
    call<{ ok: boolean }>(`/videos/${encodeURIComponent(id)}/render`, { method: 'POST' }),
  saveSpec: (id: string, spec: unknown) =>
    call<{ ok: boolean; scenes?: number }>(`/videos/${encodeURIComponent(id)}/spec`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(spec),
    }),
  createFromSource: (name: string, sourcePath: string) =>
    call<{ id: string; name: string }>('/videos', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, sourcePath }),
    }),
  createFromArxiv: (arxiv: string) =>
    call<{ id: string; name: string }>('/videos', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ arxiv }),
    }),
};
