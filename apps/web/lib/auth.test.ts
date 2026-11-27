import { describe, expect, it } from 'vitest';
import { authorized } from './auth';

describe('authorized', () => {
  const prev = process.env.AUTH_TOKEN;

  it('accepts the configured token', () => {
    process.env.AUTH_TOKEN = 'secret';
    expect(authorized(new Request('http://local', { headers: { 'x-auth-token': 'secret' } }))).toBe(true);
  });

  it('rejects a missing or wrong token', () => {
    process.env.AUTH_TOKEN = 'secret';
    expect(authorized(new Request('http://local'))).toBe(false);
    expect(authorized(new Request('http://local', { headers: { 'x-auth-token': 'nope' } }))).toBe(false);
  });

  it('falls back to the development default', () => {
    delete process.env.AUTH_TOKEN;
    expect(authorized(new Request('http://local', { headers: { 'x-auth-token': 'change-me' } }))).toBe(true);
  });

  if (prev === undefined) delete process.env.AUTH_TOKEN;
  else process.env.AUTH_TOKEN = prev;
});
