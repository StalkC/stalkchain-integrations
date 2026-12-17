import { describe, expect, it } from 'vitest';
import { hmacSha256Hex, isExpired, timingSafeEqual, verifyAsanaRequest } from '../src/signature';
import { ORIGIN, SECRET, future, signedGet, signedPost } from './helpers';

describe('hmacSha256Hex', () => {
  it('matches the well-known HMAC-SHA256 test vector', async () => {
    expect(await hmacSha256Hex('key', 'The quick brown fox jumps over the lazy dog')).toBe(
      'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8',
    );
  });
});

describe('timingSafeEqual', () => {
  it('compares strings', () => {
    expect(timingSafeEqual('abc', 'abc')).toBe(true);
    expect(timingSafeEqual('abc', 'abd')).toBe(false);
    expect(timingSafeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('isExpired', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  it('accepts ISO dates in the future and rejects the past', () => {
    expect(isExpired('2026-12-17T12:01:00Z', now)).toBe(false);
    expect(isExpired('2026-12-17T11:59:00Z', now)).toBe(true);
  });
  it('accepts milliseconds (and seconds) since epoch', () => {
    expect(isExpired(String(now + 1000), now)).toBe(false);
    expect(isExpired(now - 1000, now)).toBe(true);
    expect(isExpired(String(Math.floor(now / 1000) + 60), now)).toBe(false);
  });
  it('treats missing or garbage as expired', () => {
    expect(isExpired(undefined, now)).toBe(true);
    expect(isExpired('not a date', now)).toBe(true);
  });
});

describe('verifyAsanaRequest', () => {
  it('accepts a correctly signed GET and returns its query params', async () => {
    const req = await signedGet('/widget', { resource_url: 'https://x/y', user: '1', workspace: '2' });
    const res = await verifyAsanaRequest(req, SECRET);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toMatchObject({ resource_url: 'https://x/y', user: '1', workspace: '2' });
  });

  it('signs the raw query string exactly (escaped characters included)', async () => {
    const req = await signedGet('/lookup/typeahead', { query: 'base:0xabc @handle & more' });
    expect(new URL(req.url).search).toContain('%40handle');
    expect((await verifyAsanaRequest(req, SECRET)).ok).toBe(true);
  });

  it('rejects a GET with a tampered query', async () => {
    const req = await signedGet('/widget', { user: '1' });
    const tampered = new Request(req.url.replace('user=1', 'user=2'), { headers: req.headers });
    expect(await verifyAsanaRequest(tampered, SECRET)).toEqual({ ok: false, status: 400, error: 'Invalid or missing request signature.' });
  });

  it('rejects a missing signature and a wrong secret', async () => {
    const qs = new URLSearchParams({ expires_at: future() }).toString();
    expect((await verifyAsanaRequest(new Request(`${ORIGIN}/widget?${qs}`), SECRET)).ok).toBe(false);
    expect((await verifyAsanaRequest(await signedGet('/widget', {}, 'other_secret'), SECRET)).ok).toBe(false);
  });

  it('rejects an expired request even when the signature is valid', async () => {
    const req = await signedGet('/widget', { expires_at: '2020-01-01T00:00:00Z' });
    expect(await verifyAsanaRequest(req, SECRET)).toEqual({ ok: false, status: 400, error: 'Request expired.' });
  });

  it('accepts a signed POST (signature over the data string) and parses it', async () => {
    const req = await signedPost('/lookup/attach', { query: '@ansem', user: '1' });
    const res = await verifyAsanaRequest(req, SECRET);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.query).toBe('@ansem');
  });

  it('rejects a POST whose data was changed after signing', async () => {
    const req = await signedPost('/lookup/attach', { query: '@ansem' });
    const body = (await req.json()) as { data: string };
    const forged = new Request(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify({ data: body.data.replace('ansem', 'other') }),
    });
    expect((await verifyAsanaRequest(forged, SECRET)).ok).toBe(false);
  });

  it('rejects POST bodies without a string data field or that are not JSON', async () => {
    const noData = new Request(`${ORIGIN}/x`, { method: 'POST', body: JSON.stringify({ query: 'x' }) });
    expect(await verifyAsanaRequest(noData, SECRET)).toMatchObject({ ok: false, status: 400 });
    const notJson = new Request(`${ORIGIN}/x`, { method: 'POST', body: 'nope' });
    expect(await verifyAsanaRequest(notJson, SECRET)).toMatchObject({ ok: false, status: 400 });
  });
});
