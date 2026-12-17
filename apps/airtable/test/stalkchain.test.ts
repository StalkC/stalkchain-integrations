import { describe, expect, it } from 'vitest';
import { StalkChainClient, StalkChainError } from '../frontend/core/stalkchain';
import { mockFetch } from './helpers';

describe('StalkChainClient', () => {
  it('posts tool args with the key and X-Max-Credits, and reads the charge headers', async () => {
    const { fetch, seen } = mockFetch(() => [
      200,
      { data: { tokens: [] }, credits: { charged: 250, remaining: 9750 }, meta: {} },
      { 'x-credits-charged': '0', 'x-credits-remaining': '9750' },
    ]);
    const res = await new StalkChainClient('sc_test_key', fetch).call('stalkchain_token_prices', { tokens: ['a'] }, 250);
    expect(seen[0].url).toBe('https://data.stalkchain.com/api/v1/tools/stalkchain_token_prices');
    expect(seen[0].method).toBe('POST');
    expect(seen[0].headers.Authorization).toBe('Bearer sc_test_key');
    expect(seen[0].headers['X-Max-Credits']).toBe('250');
    expect(seen[0].body).toEqual({ tokens: ['a'] });
    // Header wins over the body: an idempotent replay is charged 0.
    expect(res).toEqual({ data: { tokens: [] }, charged: 0, remaining: 9750 });
  });

  it('refuses tool names outside the stalkchain_ namespace', async () => {
    const { fetch } = mockFetch(() => [200, {}]);
    await expect(new StalkChainClient('k', fetch).call('agent_buy', {})).rejects.toThrow('Invalid tool name');
  });

  it('turns API errors into StalkChainError with retry hints', async () => {
    const { fetch } = mockFetch(() => [
      429,
      { error: { code: 'rate_limited', message: 'Slow down', retryable: true, retry_after_seconds: 3, next_steps: ['Wait'] } },
    ]);
    const err = await new StalkChainClient('k', fetch).call('stalkchain_token_onchain', { token: 'x' }).catch((e) => e);
    expect(err).toBeInstanceOf(StalkChainError);
    expect(err).toMatchObject({ status: 429, code: 'rate_limited', retryable: true, retryAfterSeconds: 3, nextSteps: ['Wait'] });
  });

  it('quotes a call for free and reads the balance', async () => {
    const { fetch, seen } = mockFetch(() => [200, { data: { tool: 't', credits_estimated: 500, balance_credits: 1200 } }]);
    const q = await new StalkChainClient('k', fetch).quote('stalkchain_fomo_kol_holders', { address: 'x' });
    expect(seen[0].url).toBe('https://data.stalkchain.com/api/v1/quote');
    expect(seen[0].body).toEqual({ tool: 'stalkchain_fomo_kol_holders', params: { address: 'x' } });
    expect(q).toEqual({ credits: 500, balance: 1200 });
  });

  it('reads the balance from /me', async () => {
    const { fetch, seen } = mockFetch(() => [200, { data: { credits: 4200, email: 'a@b.c' } }]);
    expect(await new StalkChainClient('k', fetch).me()).toEqual({ credits: 4200, email: 'a@b.c' });
    expect(seen[0].method).toBe('GET');
  });
});
