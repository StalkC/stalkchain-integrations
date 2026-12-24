// End to end: runs the real Worker in workerd (wrangler dev), signs requests with a real Ed25519
// key the way Discord does, and plays both Discord and StalkChain on a local server. No network.
import { spawn } from 'node:child_process';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const API_KEY = 'sc_e2e_key_1234567890abcd';
const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const EVM = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const GUILD = '100';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const publicKeyHex = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');

// ---- stand-in for Discord's webhook API and StalkChain's REST API ----
const TOOL_RESULTS = {
  stalkchain_token_quality: { symbol: 'Bonk', organicScore: 91, audit: { mintAuthorityDisabled: true } },
  stalkchain_token_info: { symbol: 'USDC', chainLabel: 'Base', priceUsd: 1 },
  stalkchain_wallet_portfolio: { totalValueUsd: 1234567, holdings: [{ symbol: 'SOL', valueUsd: 1234567, chainLabel: 'Solana' }] },
  stalkchain_fomo_trader_report: { identity: { handle: 'unipcs', pnlUsd: 125000 } },
  stalkchain_fomo_leaderboard: { traders: [{ rank: 1, handle: 'unipcs', pnlUsd: 976696, trades: 9345 }] },
  stalkchain_fomo_multi_trader_entries: { alertsScanned: 40, matches: [{ token: 'WIF', tokenAddress: MINT, distinctTraders: 4, traders: [] }] },
};
const edits = new Map();
const toolCalls = [];
const portalCalls = [];
let upstreamStatus = 200;
const mock = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  const send = (status, json) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(json));
  const edit = req.url.match(/^\/discord\/webhooks\/app\/([^/]+)\/messages\/@original$/);
  if (edit && req.method === 'PATCH') {
    edits.set(edit[1], JSON.parse(body));
    return send(200, {});
  }
  if (req.url.startsWith('/discord/applications/') && req.headers.authorization === 'Bot e2e-bot-token') {
    portalCalls.push({ call: `${req.method} ${req.url}`, body: JSON.parse(body) });
    return send(200, req.method === 'PUT' ? JSON.parse(body) : { id: '42', name: 'StalkChain' });
  }
  if (req.headers.authorization !== `Bearer ${API_KEY}`) return send(401, { error: { code: 'unauthorized', message: 'bad key' } });
  if (req.url === '/api/v1/me') return send(200, { data: { credits: 5000 } });
  const tool = req.url.match(/^\/api\/v1\/tools\/(\w+)$/)?.[1];
  if (!TOOL_RESULTS[tool]) return send(404, {});
  toolCalls.push(tool);
  if (upstreamStatus !== 200) return send(upstreamStatus, { error: { code: 'x', message: 'upstream said no' } });
  send(200, { data: TOOL_RESULTS[tool], credits: { charged: 250 } });
});
const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const mockPort = await listen(mock);
const probe = createServer();
const port = await listen(probe);
await new Promise((resolve) => probe.close(resolve));

// ---- the Worker ----
const origin = `http://127.0.0.1:${port}`;
const state = mkdtempSync(join(tmpdir(), 'stalkchain-discord-e2e-'));
const vars = {
  DISCORD_APPLICATION_ID: 'app',
  DISCORD_PUBLIC_KEY: publicKeyHex,
  SETTINGS_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  STALKCHAIN_BASE_URL: `http://127.0.0.1:${mockPort}`,
  DISCORD_API_BASE: `http://127.0.0.1:${mockPort}/discord`,
};
const wrangler = spawn(
  process.execPath,
  ['node_modules/wrangler/bin/wrangler.js', 'dev', '--local', '--ip', '127.0.0.1', '--port', String(port), '--persist-to', state, ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])],
  { cwd: new URL('..', import.meta.url), env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' }, stdio: ['ignore', 'pipe', 'pipe'] },
);
let log = '';
for (const stream of [wrangler.stdout, wrangler.stderr]) stream.on('data', (d) => (log += d));

async function until(what, get, ms) {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = await get();
    if (value) return value;
    if (Date.now() > deadline || wrangler.exitCode !== null) throw new Error(`Timed out waiting for ${what}\n${log}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

// ---- Discord's side ----
async function post(path, payload, { tamper = false } = {}) {
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = sign(null, Buffer.from(timestamp + body), privateKey).toString('hex');
  return fetch(origin + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-signature-ed25519': signature, 'x-signature-timestamp': timestamp },
    body: tamper ? `${body} ` : body,
  });
}
let n = 0;
async function command(name, options = {}, permissions = '0') {
  const token = `token-${++n}`;
  const res = await post('/interactions', {
    type: 2,
    application_id: 'app',
    token,
    guild_id: GUILD,
    member: { user: { id: '7', username: 'maya' }, permissions },
    authorizing_integration_owners: { 0: GUILD },
    data: { name: 'stalkchain', options: [{ type: 1, name, options: Object.entries(options).map(([k, value]) => ({ name: k, value })) }] },
  });
  assert.equal(res.status, 200, name);
  const first = await res.json();
  if (first.type !== 5) return JSON.stringify(first.data);
  return JSON.stringify(await until(`the ${name} answer`, () => edits.get(token), 5000));
}

let passed = 0;
async function step(name, run) {
  await run();
  passed++;
  console.log(`ok  ${name}`);
}

try {
  await until('wrangler dev', () => fetch(`${origin}/health`).then((r) => r.ok, () => false), 45_000);

  await step('signed PING answers PONG', async () => {
    const res = await post('/interactions', { type: 1 });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /application\/json/);
    assert.deepEqual(await res.json(), { type: 1 });
  });
  await step('a body changed after signing is rejected with 401', async () => assert.equal((await post('/interactions', { type: 1 }, { tamper: true })).status, 401));
  await step('an unsigned request is rejected with 401', async () => assert.equal((await fetch(`${origin}/interactions`, { method: 'POST', body: '{"type":1}' })).status, 401));
  await step('help works without a key', async () => assert.match(await command('help'), /StalkChain commands/));
  await step('a lookup without a key explains how to connect', async () => {
    assert.match(await command('token', { address: MINT }), /Connect a StalkChain API key first/);
    assert.equal(toolCalls.length, 0);
  });
  await step('connecting a server key needs Manage Server', async () => assert.match(await command('connect', { for: 'server' }), /Manage Server permission/));
  await step('the connect link stores a checked key', async () => {
    const answer = JSON.parse(await command('connect', { for: 'server' }, '32'));
    const link = new URL(answer.components[0].components[0].url);
    assert.equal(link.origin, origin);
    assert.match(await (await fetch(link)).text(), /@maya/);
    const submit = (api_key) => fetch(`${origin}/connect`, { method: 'POST', body: new URLSearchParams({ t: link.searchParams.get('t'), api_key }) });
    const bad = await submit('sc_not_the_right_key');
    assert.equal(bad.status, 400);
    assert.match(await bad.text(), /did not accept this key/);
    const good = await submit(API_KEY);
    assert.equal(good.status, 200);
    assert.match(await good.text(), /Key connected/);
  });

  const lookups = [
    ['token', { address: MINT }, 'stalkchain_token_quality', /Bonk/],
    ['token', { address: EVM, chain: 'base' }, 'stalkchain_token_info', /USDC/],
    ['wallet', { address: MINT }, 'stalkchain_wallet_portfolio', /\$1\.23M/],
    ['trader', { handle: 'unipcs' }, 'stalkchain_fomo_trader_report', /\+\$125\.0K/],
    ['traders', {}, 'stalkchain_fomo_leaderboard', /\+\$976\.7K/],
    ['smart-money', { window: 60 }, 'stalkchain_fomo_multi_trader_entries', /WIF/],
  ];
  for (const [name, options, tool, expected] of lookups) {
    await step(`/stalkchain ${name} answers from ${tool}`, async () => {
      assert.match(await command(name, options), expected);
      assert.equal(toolCalls.at(-1), tool);
    });
  }
  for (const [status, expected] of [[402, /out of credits/], [404, /upstream said no/], [500, /Try again in a minute/]]) {
    await step(`an upstream ${status} becomes a clear message`, async () => {
      upstreamStatus = status;
      assert.match(await command('traders'), expected);
    });
  }
  upstreamStatus = 200;
  await step('status shows the balance to a manager', async () => assert.match(await command('status', {}, '32'), /sc_…abcd.*5,000 credits left/));
  await step('disconnect deletes the key', async () => {
    await command('disconnect', { for: 'server' }, '32');
    assert.match(await command('traders'), /Connect a StalkChain API key first/);
  });
  await step('configure-app.mjs applies the manifest', async () => {
    const env = { ...process.env, DISCORD_BOT_TOKEN: 'e2e-bot-token', DISCORD_API_BASE: vars.DISCORD_API_BASE };
    const child = spawn(process.execPath, ['scripts/configure-app.mjs'], { cwd: new URL('..', import.meta.url), env, stdio: ['ignore', 'ignore', 'inherit'] });
    assert.equal(await new Promise((resolve) => child.once('exit', resolve)), 0);
    assert.deepEqual(portalCalls.map((c) => c.call), ['PATCH /discord/applications/@me', 'PUT /discord/applications/42/commands']);
    assert.match(portalCalls[0].body.icon, /^data:image\/png;base64,/);
    assert.equal(portalCalls[1].body[0].name, 'stalkchain');
  });
  console.log(`${passed} end-to-end checks passed`);
} catch (e) {
  console.error(e);
  console.error(log);
  process.exitCode = 1;
} finally {
  wrangler.kill();
  await new Promise((resolve) => (wrangler.exitCode === null && wrangler.signalCode === null ? wrangler.once('exit', resolve) : resolve()));
  mock.closeAllConnections();
  mock.close();
  rmSync(state, { recursive: true, force: true });
}
