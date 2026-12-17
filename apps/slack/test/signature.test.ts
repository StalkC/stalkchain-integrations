import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index';
import { FORM, TestCtx, installTeam, makeEnv, mockFetch, signedRequest, slashCommand } from './helpers';

afterEach(() => vi.unstubAllGlobals());

async function send(req: Request) {
  const env = makeEnv();
  await installTeam(env);
  mockFetch();
  const ctx = new TestCtx();
  const res = await worker.fetch(req, env, ctx as unknown as ExecutionContext);
  await ctx.settle();
  return res;
}

describe('X-Slack-Signature verification', () => {
  const body = slashCommand('help');

  it('accepts a correctly signed request', async () => {
    const res = await send(await signedRequest(body, FORM));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('StalkChain commands');
  });

  it('rejects a request without a signature', async () => {
    const res = await send(await signedRequest(body, FORM, { omitSignature: true }));
    expect(res.status).toBe(401);
  });

  it('rejects a request signed with another secret', async () => {
    const res = await send(await signedRequest(body, FORM, { secret: 'wrong-secret' }));
    expect(res.status).toBe(401);
  });

  it('rejects a body changed after signing', async () => {
    const res = await send(await signedRequest(body, FORM, { tamper: true }));
    expect(res.status).toBe(401);
  });

  it('rejects a replayed request older than 5 minutes', async () => {
    const res = await send(await signedRequest(body, FORM, { timestamp: Math.floor(Date.now() / 1000) - 6 * 60 }));
    expect(res.status).toBe(401);
  });

  it('runs no handler for an unsigned request', async () => {
    const env = makeEnv();
    const { calls } = mockFetch();
    const req = await signedRequest(slashCommand(`token DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`), FORM, { secret: 'nope' });
    const ctx = new TestCtx();
    await worker.fetch(req, env, ctx as unknown as ExecutionContext);
    await ctx.settle();
    expect(calls).toHaveLength(0);
  });
});

describe('workspaces without an installation', () => {
  it('answers a reinstall hint instead of a 500', async () => {
    const env = makeEnv();
    mockFetch();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = await worker.fetch(await signedRequest(slashCommand('help'), FORM), env, new TestCtx() as unknown as ExecutionContext);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { text: string }).text).toContain('Reinstall it');
  });
});

describe('public routes', () => {
  it('serves the landing page with an Add to Slack link', async () => {
    const res = await worker.fetch(new Request('https://slack.stalkchain.com/'), makeEnv(), new TestCtx() as unknown as ExecutionContext);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('href="/slack/install"');
  });

  it('starts OAuth v2 with the bot scopes', async () => {
    const res = await worker.fetch(new Request('https://slack.stalkchain.com/slack/install'), makeEnv(), new TestCtx() as unknown as ExecutionContext);
    const html = await res.text();
    const location = res.headers.get('location') ?? html;
    expect(location).toContain('https://slack.com/oauth/v2/authorize');
    expect(decodeURIComponent(location)).toContain('links:write');
  });
});
