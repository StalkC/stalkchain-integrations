import { describe, expect, it } from 'vitest';
import { CONFIG_KEY, browserKeyName, clearApiKey, looksLikeApiKey, readApiKey, saveApiKey, type ConfigLike, type StorageLike } from '../frontend/core/keyStore';

function config(canSet = true): ConfigLike & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = {};
  return {
    data,
    get: (k) => data[k],
    setAsync: async (k, v) => {
      if (v === undefined) delete data[k];
      else data[k] = v;
    },
    hasPermissionToSet: () => canSet,
  };
}

function storage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

describe('API key storage', () => {
  it('saves a shared key to globalConfig', async () => {
    const c = config();
    await saveApiKey(c, storage(), 'appX', 'base', ' sc_shared_12345 ');
    expect(c.data[CONFIG_KEY]).toBe('sc_shared_12345');
    expect(readApiKey(c, storage(), 'appX')).toEqual({ key: 'sc_shared_12345', scope: 'base' });
  });

  it('keeps a per-browser key out of globalConfig, and it wins over the shared key', async () => {
    const c = config();
    const s = storage();
    await saveApiKey(c, s, 'appX', 'base', 'sc_shared_12345');
    await saveApiKey(c, s, 'appX', 'browser', 'sc_mine_123456');
    expect(s.data.get(browserKeyName('appX'))).toBe('sc_mine_123456');
    expect(c.data[CONFIG_KEY]).toBe('sc_shared_12345');
    expect(readApiKey(c, s, 'appX')).toEqual({ key: 'sc_mine_123456', scope: 'browser' });
    expect(readApiKey(c, s, 'appOther')).toEqual({ key: 'sc_shared_12345', scope: 'base' });
  });

  it('refuses a shared save for read-only collaborators', async () => {
    await expect(saveApiKey(config(false), storage(), 'appX', 'base', 'sc_shared_12345')).rejects.toThrow('Only base editors');
  });

  it('clears the key from where it was stored', async () => {
    const c = config();
    const s = storage();
    await saveApiKey(c, s, 'appX', 'browser', 'sc_mine_123456');
    await clearApiKey(c, s, 'appX', 'browser');
    expect(readApiKey(c, s, 'appX')).toBeNull();
  });

  it('recognises StalkChain key format', () => {
    expect(looksLikeApiKey('sc_live_abcdef123')).toBe(true);
    expect(looksLikeApiKey('pat123.abc')).toBe(false);
  });
});
