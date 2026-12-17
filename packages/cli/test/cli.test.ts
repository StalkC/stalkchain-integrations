import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseKeyValues, run, type CliIO } from '../src/cli.js';
import { StalkChain, StalkChainError, extractTools } from '../src/sdk.js';

type Call = { url: string; init: RequestInit };

function mockFetch(responses: Record<string, { status?: number; body: unknown }>) {
  const calls: Call[] = [];
  const fn = vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const path = new URL(url).pathname + new URL(url).search;
    const match = Object.keys(responses).find((k) => path.startsWith(k));
    const r = match ? responses[match] : { status: 404, body: { error: { code: 'not_found', message: 'nope' } } };
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } });
  });
  return { fn, calls };
}

let home: string;
let out: string[];
let err: string[];

function io(fetch: CliIO['fetch'], env: Record<string, string> = {}, prompt?: CliIO['prompt']): CliIO {
  return { stdout: (s) => out.push(s), stderr: (s) => err.push(s), env: { HOME: home, ...env }, fetch, prompt };
}

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'stalkchain-test-'));
  out = [];
  err = [];
});

describe('SDK', () => {
  it('sends bearer auth and JSON body to /api/v1/tools/<tool>', async () => {
    const { fn, calls } = mockFetch({ '/api/v1/tools/stalkchain_token_onchain': { body: { data: { holders: 42 } } } });
    const sc = new StalkChain({ apiKey: 'sc_test', fetch: fn });
    const res = await sc.call('stalkchain_token_onchain', { token: 'So11111111111111111111111111111111111111112' }, { maxCredits: 300, idempotencyKey: 'k1' });
    expect(res).toEqual({ data: { holders: 42 } });
    expect(calls[0].url).toBe('https://data.stalkchain.com/api/v1/tools/stalkchain_token_onchain');
    expect(calls[0].init.method).toBe('POST');
    const h = calls[0].init.headers as Record<string, string>;
    expect(h.Authorization).toBe('Bearer sc_test');
    expect(h['X-Max-Credits']).toBe('300');
    expect(h['Idempotency-Key']).toBe('k1');
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ token: 'So11111111111111111111111111111111111111112' });
  });

  it('throws StalkChainError with code and next steps', async () => {
    const { fn } = mockFetch({
      '/api/v1/me': { status: 401, body: { error: { code: 'unauthorized', message: 'bad key', next_steps: ['make a key'] } } },
    });
    const err = await new StalkChain({ apiKey: 'x', fetch: fn }).me().catch((e) => e);
    expect(err).toBeInstanceOf(StalkChainError);
    expect(err.status).toBe(401);
    expect(err.code).toBe('unauthorized');
    expect(err.nextSteps).toEqual(['make a key']);
  });

  it('rejects tool names that would escape the tools path', () => {
    const sc = new StalkChain({ fetch: vi.fn() });
    expect(() => sc.call('../me')).toThrow(/Invalid tool name/);
  });

  it('extracts tools from the shapes the list endpoint can return', () => {
    expect(extractTools({ data: { tools: [{ name: 'a' }] } })).toEqual([{ name: 'a' }]);
    expect(extractTools({ tools: [{ name: 'b' }] })).toEqual([{ name: 'b' }]);
    expect(extractTools({ data: [{ name: 'c' }] })).toEqual([{ name: 'c' }]);
    expect(extractTools(['d'])).toEqual([{ name: 'd' }]);
    expect(extractTools({})).toEqual([]);
  });

  it('searches the catalog without a key', async () => {
    const { fn, calls } = mockFetch({ '/api/v1/catalog/search': { body: { data: { results: [] } } } });
    await new StalkChain({ fetch: fn }).searchCatalog('token holders');
    expect(calls[0].url).toBe('https://data.stalkchain.com/api/v1/catalog/search?q=token%20holders');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBeUndefined();
  });
});

describe('CLI', () => {
  it('parses key=value pairs with JSON-looking values', () => {
    expect(parseKeyValues(['window=7d', 'limit=5', 'verifiedOnly=true', 'chains=["solana","base"]'])).toEqual({
      window: '7d',
      limit: 5,
      verifiedOnly: true,
      chains: ['solana', 'base'],
    });
  });

  it('login verifies the key with /me and stores it with 0600 permissions', async () => {
    const { fn, calls } = mockFetch({ '/api/v1/me': { body: { data: { credits: 1000 } } } });
    const code = await run(['login', '--key', 'sc_abc'], io(fn));
    expect(code).toBe(0);
    expect(calls[0].url).toBe('https://data.stalkchain.com/api/v1/me');
    const file = join(home, '.config', 'stalkchain', 'config.json');
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ apiKey: 'sc_abc' });
    expect((await stat(file)).mode & 0o777).toBe(0o600);
  });

  it('login prompts when no key is passed and refuses a rejected key', async () => {
    const { fn } = mockFetch({ '/api/v1/me': { status: 401, body: { error: { code: 'unauthorized', message: 'invalid key' } } } });
    const code = await run(['login'], io(fn, {}, async () => 'sc_bad'));
    expect(code).toBe(1);
    expect(err.join('\n')).toMatch(/401 \(unauthorized\): invalid key/);
    await expect(readFile(join(home, '.config', 'stalkchain', 'config.json'), 'utf8')).rejects.toThrow();
  });

  it('uses the stored key, and STALKCHAIN_API_KEY overrides it', async () => {
    const { fn, calls } = mockFetch({ '/api/v1/me': { body: { data: { credits: 5 } } } });
    await run(['login', '--key', 'sc_stored', '--no-verify'], io(fn));
    await run(['me'], io(fn));
    await run(['me'], io(fn, { STALKCHAIN_API_KEY: 'sc_env' }));
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer sc_stored');
    expect((calls[1].init.headers as Record<string, string>).Authorization).toBe('Bearer sc_env');
    expect(JSON.parse(out[0])).toEqual({ data: { credits: 5 } });
  });

  it('call merges --json and key=value args', async () => {
    const { fn, calls } = mockFetch({ '/api/v1/tools/stalkchain_token_info': { body: { data: { symbol: 'BONK' } } } });
    const code = await run(
      ['call', 'stalkchain_token_info', '--json', '{"chain":"solana"}', 'address=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', '--max-credits', '500'],
      io(fn, { STALKCHAIN_API_KEY: 'sc_k' }),
    );
    expect(code).toBe(0);
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ chain: 'solana', address: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' });
    expect((calls[0].init.headers as Record<string, string>)['X-Max-Credits']).toBe('500');
  });

  it('token, wallet and leaderboard map to the right tools', async () => {
    const { fn, calls } = mockFetch({ '/api/v1/tools/': { body: { data: {} } } });
    const e = { STALKCHAIN_API_KEY: 'sc_k' };
    await run(['token', 'MintAddr11111111111111111111111111111111'], io(fn, e));
    await run(['wallet', '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', '--chains', 'base,ethereum'], io(fn, e));
    await run(['leaderboard', '--window', '24h', '--limit', '10'], io(fn, e));
    await run(['leaderboard'], io(fn, e));
    expect(calls.map((c) => [new URL(c.url).pathname.split('/').pop(), JSON.parse(c.init.body as string)])).toEqual([
      ['stalkchain_token_onchain', { token: 'MintAddr11111111111111111111111111111111' }],
      ['stalkchain_wallet_portfolio', { wallet: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', chains: ['base', 'ethereum'] }],
      ['stalkchain_fomo_leaderboard', { window: '24h', limit: 10 }],
      ['stalkchain_fomo_leaderboard', { window: '7d' }],
    ]);
  });

  it('tools lists names, and --search uses the free catalog without a key', async () => {
    const { fn, calls } = mockFetch({
      '/api/v1/tools': { body: { data: { tools: [{ name: 'stalkchain_health', description: 'Health check\nmore' }] } } },
      '/api/v1/catalog/search': { body: { data: { results: [{ tool: 'stalkchain_token_onchain' }] } } },
    });
    expect(await run(['tools'], io(fn, { STALKCHAIN_API_KEY: 'sc_k' }))).toBe(0);
    expect(out[0]).toBe('stalkchain_health  Health check');
    expect(await run(['tools', '--search', 'holders'], io(fn))).toBe(0);
    expect(calls[1].url).toContain('/api/v1/catalog/search?q=holders');
  });

  it('fails with a helpful message when no key is configured', async () => {
    const { fn } = mockFetch({});
    expect(await run(['me'], io(fn))).toBe(2);
    expect(err[0]).toMatch(/stalkchain login/);
  });

  it('rejects bad input with exit code 2', async () => {
    const { fn } = mockFetch({});
    const e = { STALKCHAIN_API_KEY: 'sc_k' };
    expect(await run(['leaderboard', '--window', '1y'], io(fn, e))).toBe(2);
    expect(await run(['call', 'x', '--json', '{nope'], io(fn, e))).toBe(2);
    expect(await run(['bogus'], io(fn, e))).toBe(2);
    expect(fn).not.toHaveBeenCalled();
  });
});
