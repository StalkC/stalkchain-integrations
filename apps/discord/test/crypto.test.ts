import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from '../src/crypto';
import { API_KEY, makeEnv } from './helpers';

const key = makeEnv().SETTINGS_ENCRYPTION_KEY;

describe('API key encryption', () => {
  it('round-trips and never stores the plaintext', async () => {
    const sealed = await encryptSecret(key, API_KEY, 'guild:1');
    expect(sealed).toMatch(/^v1:/);
    expect(sealed).not.toContain(API_KEY);
    expect(await decryptSecret(key, sealed, 'guild:1')).toBe(API_KEY);
  });

  it('uses a fresh IV each time', async () => {
    expect(await encryptSecret(key, API_KEY, 'guild:1')).not.toBe(await encryptSecret(key, API_KEY, 'guild:1'));
  });

  it("will not decrypt with another owner's context", async () => {
    const sealed = await encryptSecret(key, API_KEY, 'guild:1');
    await expect(decryptSecret(key, sealed, 'guild:2')).rejects.toThrow();
  });

  it('will not decrypt with another encryption key', async () => {
    const sealed = await encryptSecret(key, API_KEY, 'guild:1');
    const other = btoa(String.fromCharCode(...new Array(32).fill(2)));
    await expect(decryptSecret(other, sealed, 'guild:1')).rejects.toThrow();
  });

  it('rejects an encryption key that is not 32 bytes', async () => {
    await expect(encryptSecret(btoa('short'), API_KEY, 'guild:1')).rejects.toThrow('32 bytes');
  });
});
