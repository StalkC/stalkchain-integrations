import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, signJwtHs256, verifySentrySignature } from '../src/crypto';
import { handle } from '../src/index';
import { CLIENT_SECRET, ENCRYPTION_KEY, INSTALL, makeCtx, makeEnv, mockFetch, sign, signedRequest } from './helpers';
import { createHmac } from 'node:crypto';

const deps = () => ({ fetch: mockFetch([]).fetch, now: () => Date.parse('2026-12-17T12:00:00Z') });

describe('Sentry-Hook-Signature / Sentry-App-Signature', () => {
  const body = '{"action":"created","installation":{"uuid":"x"},"data":{"issue":{"id":"1"}}}';

  it('accepts the HMAC-SHA256 hex digest of the raw body keyed with the client secret', async () => {
    expect(await verifySentrySignature(body, sign(body), CLIENT_SECRET)).toBe(true);
  });

  it('is computed over the exact bytes, not re-serialized JSON', async () => {
    const spaced = '{ "action": "created" }';
    const reserialized = JSON.stringify(JSON.parse(spaced));
    expect(await verifySentrySignature(spaced, sign(spaced), CLIENT_SECRET)).toBe(true);
    expect(await verifySentrySignature(spaced, sign(reserialized), CLIENT_SECRET)).toBe(false);
  });

  it('rejects a wrong secret, a tampered body, a missing or truncated header', async () => {
    expect(await verifySentrySignature(body, sign(body, 'other-secret'), CLIENT_SECRET)).toBe(false);
    expect(await verifySentrySignature(body.replace('created', 'deleted'), sign(body), CLIENT_SECRET)).toBe(false);
    expect(await verifySentrySignature(body, null, CLIENT_SECRET)).toBe(false);
    expect(await verifySentrySignature(body, sign(body).slice(0, 40), CLIENT_SECRET)).toBe(false);
    expect(await verifySentrySignature(body, sign(body), '')).toBe(false);
  });

  it('signs an empty body (select-option GETs) the same way', async () => {
    expect(await verifySentrySignature('', sign(''), CLIENT_SECRET)).toBe(true);
  });

  it('webhook endpoint answers 401 without a valid Sentry-Hook-Signature', async () => {
    const env = makeEnv();
    const payload = { action: 'deleted', installation: { uuid: INSTALL }, data: {} };
    const bad = signedRequest('/webhook', payload, 'sentry-hook-signature', { 'sentry-hook-resource': 'installation' }, 'wrong');
    expect((await handle(bad, env, makeCtx().ctx, deps())).status).toBe(401);
    const unsigned = new Request('https://worker.test/webhook', { method: 'POST', body: JSON.stringify(payload) });
    expect((await handle(unsigned, env, makeCtx().ctx, deps())).status).toBe(401);
    const good = signedRequest('/webhook', payload, 'sentry-hook-signature', { 'sentry-hook-resource': 'installation' });
    expect((await handle(good, env, makeCtx().ctx, deps())).status).toBe(200);
  });

  it('webhook signatures are not accepted on UI component routes (they use Sentry-App-Signature)', async () => {
    const env = makeEnv();
    const payload = { installationId: INSTALL, fields: [] };
    const res = await handle(signedRequest('/sentry/alert-action', payload, 'sentry-hook-signature'), env, makeCtx().ctx, deps());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ message: 'Invalid signature.' });
  });
});

describe('crypto helpers', () => {
  it('round-trips the StalkChain key through AES-GCM and never stores it in clear', async () => {
    const sealed = await encryptSecret('sc_secret', ENCRYPTION_KEY);
    expect(sealed).not.toContain('sc_secret');
    expect(await decryptSecret(sealed, ENCRYPTION_KEY)).toBe('sc_secret');
    await expect(decryptSecret(sealed, Buffer.alloc(32, 9).toString('base64'))).rejects.toThrow();
  });

  it('produces an HS256 JWT that verifies with the client secret', async () => {
    const jwt = await signJwtHs256({ iss: 'id', sub: 'id', iat: 1, exp: 61, jti: 'j' }, CLIENT_SECRET);
    const [h, p, s] = jwt.split('.');
    const expected = createHmac('sha256', CLIENT_SECRET).update(`${h}.${p}`).digest('base64url');
    expect(s).toBe(expected);
    expect(JSON.parse(Buffer.from(h!, 'base64url').toString())).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(JSON.parse(Buffer.from(p!, 'base64url').toString())).toMatchObject({ iss: 'id', exp: 61 });
  });
});
