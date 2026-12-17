'use strict';

const nock = require('nock');
const zapier = require('zapier-platform-core');
const App = require('../index');

const appTester = zapier.createAppTester(App);
zapier.tools.env.inject();

const API = 'https://data.stalkchain.com';
const authData = { apiKey: 'sc_test' };
const ok = (data, charged = 250) => ({ data, credits: { charged, remaining: 9000 }, meta: { tool: 't', generatedAt: '2026-12-17T00:00:00.000Z', durationMs: 5 } });

beforeAll(() => nock.disableNetConnect());
afterEach(() => {
  expect(nock.isDone()).toBe(true);
  nock.cleanAll();
});

describe('authentication', () => {
  it('tests the key with GET /api/v1/me and labels the connection with the email', async () => {
    nock(API, { reqheaders: { authorization: 'Bearer sc_test' } })
      .get('/api/v1/me')
      .reply(200, { data: { email: 'a@b.co', credits: 5 }, meta: {} });
    const res = await appTester(App.authentication.test, { authData });
    expect(res.data.email).toBe('a@b.co');
    const label = App.authentication.connectionLabel({}, { inputData: res });
    expect(label).toBe('a@b.co');
  });

  it('surfaces a rejected key as a readable error', async () => {
    nock(API).get('/api/v1/me').reply(401, { error: { code: 'unauthorized', message: 'Invalid key.', next_steps: ['Create a key.'] } });
    await expect(appTester(App.authentication.test, { authData })).rejects.toThrow(/API key was rejected. Invalid key. Create a key./);
  });
});

describe('searches', () => {
  it('Token Safety Check posts the mint to stalkchain_token_onchain', async () => {
    nock(API, { reqheaders: { authorization: 'Bearer sc_test' } })
      .post('/api/v1/tools/stalkchain_token_onchain', { token: 'Mint1111' })
      .reply(200, ok({ holders: 12, riskScore: 3 }));
    const res = await appTester(App.searches.token_safety_check.operation.perform, { authData, inputData: { token: ' Mint1111 ' } });
    expect(res).toEqual([{ id: 'Mint1111', holders: 12, riskScore: 3, credits_charged: 250, credits_remaining: 9000, notes: undefined }]);
  });

  it('Wallet Portfolio sends chains and minimum value only when set', async () => {
    nock(API).post('/api/v1/tools/stalkchain_wallet_portfolio', { wallet: '0xabc', chains: ['base'], minValueUsd: 10 }).reply(200, ok({ totalUsd: 1 }));
    nock(API).post('/api/v1/tools/stalkchain_wallet_portfolio', { wallet: '0xdef' }).reply(200, ok({ totalUsd: 2 }));
    const a = await appTester(App.searches.wallet_portfolio.operation.perform, { authData, inputData: { wallet: '0xabc', chains: ['base'], min_value_usd: '10' } });
    const b = await appTester(App.searches.wallet_portfolio.operation.perform, { authData, inputData: { wallet: '0xdef', chains: [], min_value_usd: '' } });
    expect(a[0].totalUsd).toBe(1);
    expect(b[0].id).toBe('0xdef');
  });

  it('Trader Report strips @ and maps include theses', async () => {
    nock(API).post('/api/v1/tools/stalkchain_fomo_trader_report', { trader: 'unipcs', includeTheses: true }).reply(200, ok({ handle: 'unipcs' }, 2250));
    const res = await appTester(App.searches.trader_report.operation.perform, { authData, inputData: { trader: '@unipcs', include_theses: true } });
    expect(res[0]).toMatchObject({ id: 'unipcs', handle: 'unipcs', credits_charged: 2250 });
  });

  it('turns out-of-credits into a Zapier error with the API message', async () => {
    nock(API).post('/api/v1/tools/stalkchain_token_onchain').reply(402, { error: { code: 'out_of_credits', message: 'Not enough credits.' } });
    await expect(appTester(App.searches.token_safety_check.operation.perform, { authData, inputData: { token: 'Mint' } })).rejects.toThrow(/Not enough credits/);
  });
});

describe('creates', () => {
  it('Run Any Tool parses JSON arguments', async () => {
    nock(API).post('/api/v1/tools/stalkchain_token_info', { chain: 'solana', address: 'X' }).reply(200, ok({ symbol: 'BONK' }));
    const res = await appTester(App.creates.run_tool.operation.perform, { authData, inputData: { tool: 'stalkchain_token_info', arguments: '{"chain":"solana","address":"X"}' } });
    expect(res).toMatchObject({ symbol: 'BONK', credits_charged: 250 });
  });

  it('Run Any Tool rejects invalid JSON and unsafe tool names without calling the API', async () => {
    await expect(appTester(App.creates.run_tool.operation.perform, { authData, inputData: { tool: 'x', arguments: '{nope' } })).rejects.toThrow(/valid JSON/);
    await expect(appTester(App.creates.run_tool.operation.perform, { authData, inputData: { tool: '../me', arguments: '' } })).rejects.toThrow(/Invalid tool name/);
  });

  it('Create Price Alert maps direction and picks webhook delivery when a URL is given', async () => {
    nock(API)
      .post('/api/v1/tools/stalkchain_alert_create', { kind: 'price_below', token: 'Mint1', priceUsd: 0.5, channel: 'webhook', webhookUrl: 'https://discord.com/api/webhooks/1' })
      .reply(200, ok({ alert: { id: 'al_1', kind: 'price_below' } }, 0));
    nock(API)
      .post('/api/v1/tools/stalkchain_alert_create', { kind: 'price_above', token: 'Mint1', priceUsd: 2, channel: 'email' })
      .reply(200, ok({ id: 'al_2' }, 0));
    const a = await appTester(App.creates.create_price_alert.operation.perform, {
      authData,
      inputData: { token: 'Mint1', direction: 'below', price_usd: '0.5', webhook_url: 'https://discord.com/api/webhooks/1' },
    });
    const b = await appTester(App.creates.create_price_alert.operation.perform, { authData, inputData: { token: 'Mint1', direction: 'above', price_usd: 2 } });
    expect(a.id).toBe('al_1');
    expect(b.id).toBe('al_2');
  });
});

describe('triggers', () => {
  it('New Multi-Trader Entry returns one record per token+chain with a stable id', async () => {
    nock(API)
      .post('/api/v1/tools/stalkchain_fomo_multi_trader_entries', { windowMinutes: 30, minTraders: 2, side: 'buy', chain: 'solana', limit: 50 })
      .reply(
        200,
        ok({
          matches: [
            { token: 'SKYNET', tokenAddress: 'Mint1', chain: 'solana', distinctTraders: 2, traders: [{ handle: 'a' }, { handle: 'b' }] },
            { token: 'BLOB', tokenAddress: '0xabc', chain: null, distinctTraders: 2, traders: [] },
            { token: 'NOADDR', chain: 'solana' },
          ],
        }, 125),
      );
    const res = await appTester(App.triggers.new_multi_trader_entry.operation.perform, {
      authData,
      inputData: { window_minutes: '30', min_traders: '2', side: 'buy', chain: 'solana' },
    });
    expect(res.map((r) => r.id)).toEqual(['solana:Mint1', 'unknown:0xabc']);
    expect(res[0].trader_handles).toBe('a, b');
  });

  it('uses defaults and handles an empty window', async () => {
    nock(API).post('/api/v1/tools/stalkchain_fomo_multi_trader_entries', { windowMinutes: 60, minTraders: 3, side: 'buy', limit: 50 }).reply(200, ok({ matches: [] }, 125));
    const res = await appTester(App.triggers.new_multi_trader_entry.operation.perform, { authData, inputData: {} });
    expect(res).toEqual([]);
  });

  it('tool list feeds the dropdown from GET /api/v1/tools', async () => {
    nock(API).get('/api/v1/tools').reply(200, { data: { tools: [{ name: 'stalkchain_z' }, { name: 'stalkchain_a' }] } });
    const res = await appTester(App.triggers.tool_list.operation.perform, { authData });
    expect(res).toEqual([{ id: 'stalkchain_a', name: 'stalkchain_a' }, { id: 'stalkchain_z', name: 'stalkchain_z' }]);
  });
});
