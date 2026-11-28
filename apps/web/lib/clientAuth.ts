'use client';

/**
 * The app is guarded by one shared token. Browsers cannot read the server's
 * environment, so it is supplied once through the token prompt and kept in
 * localStorage; every API call goes through `authFetch`, which attaches it.
 */
export const TOKEN_KEY = 'animora_token';

export function getToken(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(TOKEN_KEY) ?? '';
}

export function setToken(token: string): void {
  window.localStorage.setItem(TOKEN_KEY, token);
}

/** Fetch that always carries the token and surfaces a 401 as an app event. */
export async function authFetch(url: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('x-auth-token', getToken());
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) window.dispatchEvent(new Event('animora:unauthorized'));
  return res;
}
