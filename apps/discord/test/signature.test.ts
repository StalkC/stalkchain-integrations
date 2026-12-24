import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadKey, saveKey } from '../src/keys';
import { API_KEY, MINT, USER, interaction, makeEnv, mockFetch, send, signedRequest } from './helpers';

afterEach(() => vi.unstubAllGlobals());

describe('Ed25519 signature verification', () => {
  it('answers a signed PING with PONG', async () => {
    const { res } = await send(makeEnv(), await signedRequest('/interactions', { type: 1 }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({ type: 1 });
  });

  it.each([
    ['another key signed it', { wrongKey: true }],
    ['the body changed after signing', { tamper: true }],
    ['the signature is missing', { headers: (h: Record<string, string>) => delete h['x-signature-ed25519'] }],
    ['the signature is not hex', { headers: (h: Record<string, string>) => (h['x-signature-ed25519'] = 'zz'.repeat(64)) }],
    ['the signature is too short', { headers: (h: Record<string, string>) => (h['x-signature-ed25519'] = 'ab') }],
    ['the timestamp is missing', { headers: (h: Record<string, string>) => delete h['x-signature-timestamp'] }],
    ['the timestamp changed', { headers: (h: Record<string, string>) => (h['x-signature-timestamp'] = '1') }],
  ])('rejects with 401 when %s', async (_name, opts) => {
    for (const path of ['/interactions', '/events']) {
      const { res } = await send(makeEnv(), await signedRequest(path, { type: 1 }, opts));
      expect(res.status).toBe(401);
    }
  });

  it('runs nothing for a badly signed command', async () => {
    const env = makeEnv();
    await saveKey(env, `user:${USER}`, API_KEY);
    const { calls } = mockFetch();
    const { settle } = await send(env, await signedRequest('/interactions', interaction('token', { address: MINT }), { wrongKey: true }));
    await settle();
    expect(calls).toHaveLength(0);
  });
});

describe('webhook events', () => {
  it('acknowledges PING with an empty 204', async () => {
    const { res } = await send(makeEnv(), await signedRequest('/events', { version: 1, type: 0 }));
    expect(res.status).toBe(204);
  });

  it('deletes the key of a user who removed the app', async () => {
    const env = makeEnv();
    await saveKey(env, `user:${USER}`, API_KEY);
    await saveKey(env, 'user:someone-else', API_KEY);
    const event = { version: 1, type: 1, event: { type: 'APPLICATION_DEAUTHORIZED', data: { user: { id: USER } } } };
    const { res } = await send(env, await signedRequest('/events', event));
    expect(res.status).toBe(204);
    expect(await loadKey(env, `user:${USER}`)).toBeUndefined();
    expect(await loadKey(env, 'user:someone-else')).toBeDefined();
  });
});
