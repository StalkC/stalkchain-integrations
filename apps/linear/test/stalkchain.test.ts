import { describe, expect, it } from 'vitest';
import { StalkChain, StalkChainError } from '../src/stalkchain';
import { mockFetch } from './helpers';

describe('StalkChain client', () => {
  it('posts tool args with the bearer key and credit cap', async () => {
    const f = mockFetch({ stalkchain_alert_list: { data: { alerts: [] } } });
    await new StalkChain('sc_k', f.fn).call('stalkchain_alert_list', {}, { maxCredits: 0 });
    expect(f.calls[0]).toMatchObject({ url: 'https://data.stalkchain.com/api/v1/tools/stalkchain_alert_list', body: {} });
    expect(f.calls[0]!.headers).toMatchObject({ authorization: 'Bearer sc_k', 'x-max-credits': '0', 'content-type': 'application/json' });
  });

  it('refuses trading, agent and unknown tools before any request', () => {
    const f = mockFetch();
    const sc = new StalkChain('sc_k', f.fn);
    for (const t of ['stalkchain_agent_buy', 'stalkchain_agent_order_place', 'stalkchain_alert_create', 'stalkchain_alert_delete', '../x']) {
      expect(() => sc.call(t)).toThrow(/not allowed/);
    }
    expect(f.fn).not.toHaveBeenCalled();
  });

  it('surfaces API errors with code and retryable flag', async () => {
    const f = mockFetch({}, () => Response.json({ error: { code: 'rate_limited', message: 'slow down', retryable: true, next_steps: ['wait'] } }, { status: 429 }));
    const err = await new StalkChain('sc_k', f.fn).call('stalkchain_token_quality', { token: 'x' }).catch((e) => e);
    expect(err).toBeInstanceOf(StalkChainError);
    expect(err).toMatchObject({ status: 429, code: 'rate_limited', retryable: true, nextSteps: ['wait'] });
  });
});
