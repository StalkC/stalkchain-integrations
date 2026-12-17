import { describe, expect, it } from 'vitest';
import { decrypt, encrypt, signSession, verifySession } from '../src/crypto';
import { Store } from '../src/store';
import { makeEnv, MemoryKV } from './helpers';

const KEY = Buffer.alloc(32, 3).toString('base64');

describe('crypto', () => {
  it('round-trips AES-GCM and uses a fresh IV each time', async () => {
    const a = await encrypt('sc_secret_key', KEY);
    const b = await encrypt('sc_secret_key', KEY);
    expect(a).not.toBe(b);
    expect(await decrypt(a, KEY)).toBe('sc_secret_key');
    await expect(decrypt(a, Buffer.alloc(32, 4).toString('base64'))).rejects.toThrow();
  });

  it('refuses a key that is not 32 bytes', async () => {
    await expect(encrypt('x', Buffer.alloc(16).toString('base64'))).rejects.toThrow(/32 bytes/);
  });

  it('signs sessions that expire and cannot be forged', async () => {
    const s = await signSession('org-1', 'secret', 1000);
    expect(await verifySession(s, 'secret', 2000)).toBe('org-1');
    expect(await verifySession(s, 'other', 2000)).toBeNull();
    expect(await verifySession(s.replace('org-1', 'org-2'), 'secret', 2000)).toBeNull();
    expect(await verifySession(s, 'secret', 1000 + 13 * 3600 * 1000)).toBeNull();
    expect(await verifySession(undefined, 'secret')).toBeNull();
  });

  it('never stores the StalkChain key in plain text', async () => {
    const env = makeEnv();
    const store = new Store(env);
    const org = { orgId: 'o' } as Parameters<Store['putOrg']>[0];
    await store.setStalkchainKey(org, 'sc_plaintext_key_123');
    await store.putOrg(org);
    const raw = [...(env.STORE as unknown as MemoryKV).data.values()].join();
    expect(raw).not.toContain('sc_plaintext_key_123');
    expect(await store.stalkchainKey(org)).toBe('sc_plaintext_key_123');
    expect(org.keyHint).toBe('_123');
  });
});
