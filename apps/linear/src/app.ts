import { csrfToken, randomToken, signSession, timingSafeEqual, verifySession } from './crypto';
import type { Deps } from './deps';
import { applyTokens, authorizeUrl, exchangeCode, revokeToken } from './oauth';
import { homePage, messagePage, settingsPage } from './pages';
import { StalkChainError } from './stalkchain';
import type { OrgRecord } from './store';
import { handleAlertIngest, handleLinearWebhook } from './webhook';

const COOKIE = 'sc_linear';
const KEY_RE = /^sc_[A-Za-z0-9_-]{8,200}$/;
const FEED_TYPES = new Set(['buy', 'sell', 'thesis', 'whale', 'milestone', 'listing', 'perp', 'transfer']);
const FEED_CHAINS = new Set(['solana', 'robinhood', 'base', 'bsc', 'eth', 'monad', 'hyperliquid']);

function cookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return undefined;
}

function redirect(location: string, setCookie?: string): Response {
  const headers = new Headers({ Location: location });
  if (setCookie) headers.append('Set-Cookie', setCookie);
  return new Response(null, { status: 302, headers });
}

async function sessionOrg(req: Request, deps: Deps): Promise<OrgRecord | null> {
  const orgId = await verifySession(cookie(req, COOKIE), deps.env.SESSION_SECRET);
  return orgId ? deps.store.getOrg(orgId) : null;
}

export async function handle(req: Request, deps: Deps, ctx: Pick<ExecutionContext, 'waitUntil'>): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (req.method === 'GET' && path === '/') return homePage();
  if (req.method === 'GET' && path === '/health') return Response.json({ ok: true });
  if (req.method === 'POST' && path === '/webhooks/linear') return handleLinearWebhook(req, deps, ctx);
  const ingest = path.match(/^\/alerts\/([A-Za-z0-9-]{8,64})$/);
  if (req.method === 'POST' && ingest) return handleAlertIngest(req, deps, ingest[1]!);
  if (req.method === 'GET' && path === '/oauth/start') return oauthStart(deps);
  if (req.method === 'GET' && path === '/oauth/callback') return oauthCallback(req, deps);
  if (req.method === 'GET' && path === '/settings') return settingsGet(req, deps);
  if (req.method === 'POST' && path === '/settings') return settingsPost(req, deps);
  if (req.method === 'POST' && path === '/settings/disconnect') return disconnect(req, deps);
  return new Response('Not found', { status: 404 });
}

async function oauthStart(deps: Deps): Promise<Response> {
  const state = randomToken();
  await deps.store.putState(state);
  return redirect(authorizeUrl(deps.env, state));
}

async function oauthCallback(req: Request, deps: Deps): Promise<Response> {
  const url = new URL(req.url);
  if (url.searchParams.get('error')) return messagePage('Not connected', 'Linear did not grant access. You can try again from the start page.', 400);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state || !(await deps.store.takeState(state))) {
    return messagePage('Link expired', 'This sign-in link is invalid or expired. Start again from the StalkChain for Linear page.', 400);
  }
  const tokens = await exchangeCode(deps.env, code, deps.fetch);
  const me = await deps.linear(tokens.access_token).viewer();
  const existing = await deps.store.getOrg(me.orgId);
  // Reinstalling keeps the key and settings; tokens and identity are replaced.
  const org: OrgRecord = existing ?? {
    orgId: me.orgId,
    orgName: me.orgName,
    accessToken: '',
    refreshToken: '',
    expiresAt: 0,
    appUserId: me.id,
    enrich: true,
    feed: { enabled: false },
    ingestToken: randomToken(32),
    installedAt: new Date().toISOString(),
  };
  applyTokens(org, tokens);
  org.orgName = me.orgName;
  org.appUserId = me.id;
  org.needsReauth = false;
  await deps.store.putOrg(org);
  const session = await signSession(org.orgId, deps.env.SESSION_SECRET);
  return redirect('/settings', `${COOKIE}=${session}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=43200`);
}

async function renderSettings(deps: Deps, org: OrgRecord, extra: { notice?: string; error?: string } = {}): Promise<Response> {
  const teams = await deps.linear(org.accessToken).teams();
  return settingsPage({
    org,
    teams,
    csrf: await csrfToken(org.orgId, deps.env.SESSION_SECRET),
    ingestUrl: `${deps.env.PUBLIC_URL.replace(/\/+$/, '')}/alerts/${org.orgId}`,
    ...extra,
  });
}

async function settingsGet(req: Request, deps: Deps): Promise<Response> {
  const org = await sessionOrg(req, deps);
  if (!org) return redirect('/oauth/start');
  return renderSettings(deps, org);
}

async function checkCsrf(form: FormData, org: OrgRecord, deps: Deps): Promise<boolean> {
  const sent = form.get('csrf');
  return typeof sent === 'string' && timingSafeEqual(sent, await csrfToken(org.orgId, deps.env.SESSION_SECRET));
}

async function settingsPost(req: Request, deps: Deps): Promise<Response> {
  const org = await sessionOrg(req, deps);
  if (!org) return redirect('/oauth/start');
  const form = await req.formData();
  if (!(await checkCsrf(form, org, deps))) return messagePage('Session expired', 'Reload the settings page and try again.', 403);
  const field = (k: string) => {
    const v = form.get(k);
    return typeof v === 'string' ? v.trim() : '';
  };

  const apiKey = field('apiKey');
  if (apiKey) {
    if (!KEY_RE.test(apiKey)) return renderSettings(deps, org, { error: 'That does not look like a StalkChain API key (sc_...).' });
    try {
      await deps.stalkchain(apiKey).me();
    } catch (err) {
      if (err instanceof StalkChainError && (err.status === 401 || err.status === 403)) {
        return renderSettings(deps, org, { error: 'StalkChain rejected that key. Copy it again from data.stalkchain.com/dashboard.' });
      }
      throw err;
    }
    await deps.store.setStalkchainKey(org, apiKey);
    org.alertsSince = new Date().toISOString();
  }

  const teamId = field('teamId');
  const teams = await deps.linear(org.accessToken).teams();
  const team = teams.find((t) => t.id === teamId);
  if (!team) return renderSettings(deps, org, { error: 'Choose the Linear team that should receive alert issues.' });
  if (team.id !== org.teamId) {
    org.teamId = team.id;
    org.teamName = team.name;
    org.labelId = await deps.linear(org.accessToken).ensureLabel(team.id);
  }

  org.enrich = form.get('enrich') === 'on';
  const feedEnabled = form.get('feedEnabled') === 'on';
  const minUsd = field('feedMinUsd') ? Number(field('feedMinUsd')) : undefined;
  org.feed = {
    enabled: feedEnabled,
    type: FEED_TYPES.has(field('feedType')) ? field('feedType') : undefined,
    chain: FEED_CHAINS.has(field('feedChain')) ? field('feedChain') : undefined,
    trader: /^@?[A-Za-z0-9_.]{2,32}$/.test(field('feedTrader')) ? field('feedTrader').replace(/^@/, '') : undefined,
    minUsd: minUsd !== undefined && Number.isFinite(minUsd) && minUsd >= 0 ? minUsd : undefined,
  };
  if (!feedEnabled) org.feedCursor = undefined;
  await deps.store.putOrg(org);
  return renderSettings(deps, org, {
    notice: org.stalkchainKeyEnc ? 'Saved. New alerts will appear as issues within 5 minutes.' : 'Saved. Add your StalkChain API key to start.',
  });
}

async function disconnect(req: Request, deps: Deps): Promise<Response> {
  const org = await sessionOrg(req, deps);
  if (!org) return redirect('/');
  const form = await req.formData();
  if (!(await checkCsrf(form, org, deps))) return messagePage('Session expired', 'Reload the settings page and try again.', 403);
  await revokeToken(org.accessToken, deps.fetch);
  await deps.store.deleteOrg(org.orgId);
  const res = messagePage('Disconnected', 'StalkChain for Linear was removed from this workspace and its StalkChain key was deleted.');
  res.headers.append('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
  return res;
}
