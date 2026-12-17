// StalkChain for Sentry: a Sentry public integration on a Cloudflare Worker.
//
//   GET  /setup                      install redirect: exchange the grant code, ask for the StalkChain key
//   GET  /settings, POST /settings   key and options for one installation (secret link)
//   POST /webhook                    installation, issue and event_alert webhooks (Sentry-Hook-Signature)
//   POST /sentry/alert-action        alert-rule-action settings validation (Sentry-App-Signature)
//   POST /sentry/issue-link/create   "Link Issue → StalkChain": check the addresses on this issue
//   POST /sentry/issue-link/link     "Link Issue → StalkChain": check an address the user enters
//   GET  /r/<id>                     the report page an issue link points to

import { decryptSecret, encryptSecret, randomToken, sha256Hex, verifySentrySignature } from './crypto';
import { enrich, type CallTool, type EnrichOptions, type Report } from './enrich';
import { extractTargets, parseAddresses, parseExtraKeys, type Role, type Target } from './extract';
import { LOGO_PNG_BASE64 } from './logo';
import { renderErrorPage, renderLandingPage, renderNote, renderReportPage, renderSavedPage, renderSettingsPage, short } from './render';
import { SentryClient, apiBaseFrom, exchangeCode, type SentryCredentials } from './sentry';
import { StalkChain, StalkChainError, DEFAULT_BASE_URL, type ToolResult } from './stalkchain';
import { DEFAULT_SETTINGS, Store, type Installation, type Settings } from './store';

export interface Env {
  STORE: KVNamespace;
  SENTRY_CLIENT_ID: string;
  SENTRY_CLIENT_SECRET: string;
  /** 32 random bytes, base64: seals StalkChain keys at rest. */
  ENCRYPTION_KEY: string;
  /** Public origin of this worker, e.g. https://stalkchain-sentry.example.workers.dev */
  PUBLIC_URL: string;
  /** https://sentry.io */
  SENTRY_URL?: string;
  STALKCHAIN_BASE_URL?: string;
  /** Slug Sentry gave the integration, for the external install link. */
  SENTRY_APP_SLUG?: string;
}

/** Everything a handler needs, injectable for tests. */
export interface Deps {
  fetch: typeof fetch;
  now: () => number;
}

const defaultDeps: Deps = { fetch: (...args) => fetch(...args), now: () => Date.now() };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const html = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
/** UI components show `message` to the user. */
const uiError = (message: string, status = 400) => json({ message }, status);

const sentryUrl = (env: Env) => (env.SENTRY_URL ?? 'https://sentry.io').replace(/\/+$/, '');
const publicUrl = (env: Env) => env.PUBLIC_URL.replace(/\/+$/, '');
const logoUrl = (env: Env) => `${publicUrl(env)}/logo.png`;
const creds = (env: Env): SentryCredentials => ({ clientId: env.SENTRY_CLIENT_ID, clientSecret: env.SENTRY_CLIENT_SECRET });
const settingsUrl = (env: Env, uuid: string, token: string) => `${publicUrl(env)}/settings?installation=${encodeURIComponent(uuid)}&token=${encodeURIComponent(token)}`;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});

// ---------- StalkChain calls: per-installation cache + idempotency ----------

function cachedCaller(env: Env, store: Store, inst: Installation, apiKey: string, deps: Deps): CallTool {
  const client = new StalkChain(apiKey, env.STALKCHAIN_BASE_URL ?? DEFAULT_BASE_URL, deps.fetch);
  return async (tool, args) => {
    const argsHash = await sha256Hex(JSON.stringify(args));
    const cacheKey = `${inst.uuid}:${tool}:${argsHash}`;
    const hit = await store.getCached<ToolResult>(cacheKey);
    if (hit) return hit;
    // Same key + args within a 15-minute bucket is replayed by StalkChain for free, even if KV missed.
    const bucket = Math.floor(deps.now() / 900_000);
    const result = await client.call(tool, args, { idempotencyKey: (await sha256Hex(`${cacheKey}:${bucket}`)).slice(0, 48) });
    await store.putCached(cacheKey, { data: result.data, notes: result.notes ?? [] });
    return result;
  };
}

async function apiKeyOf(env: Env, inst: Installation): Promise<string | null> {
  return inst.stalkchainKey ? decryptSecret(inst.stalkchainKey, env.ENCRYPTION_KEY) : null;
}

function optionsFrom(settings: Settings, checks?: string): EnrichOptions {
  switch (checks) {
    case 'token':
      return { deployer: false, wallets: false };
    case 'token+deployer':
      return { deployer: true, wallets: false };
    case 'wallet':
      return { deployer: false, wallets: true };
    case 'all':
      return { deployer: true, wallets: true };
    default:
      return { deployer: settings.deployer, wallets: settings.wallets };
  }
}

function targetsFor(event: Obj, settings: Settings, extraKeys?: string, checks?: string): Target[] {
  const all = extractTargets(event, {
    extraKeys: [...parseExtraKeys(settings.extraKeys), ...parseExtraKeys(extraKeys)],
    scanMessages: settings.scanMessages,
    limit: settings.maxAddresses,
  });
  // Drop what this check will not look at; unknown roles stay and are classified by enrich().
  if (checks === 'wallet') return all.filter((t) => t.role !== 'token');
  if (checks === 'token' || checks === 'token+deployer') return all.filter((t) => t.role !== 'wallet');
  return all;
}

/** Enrich one issue and comment on it. Returns the report, or null when the event carries no address. */
export async function enrichIssue(
  env: Env,
  store: Store,
  inst: Installation,
  issueId: string,
  event: Obj,
  deps: Deps,
  opts: { checks?: string; extraKeys?: string; force?: boolean } = {},
): Promise<Report | null> {
  const apiKey = await apiKeyOf(env, inst);
  if (!apiKey) return null;
  const targets = targetsFor(event, inst.settings, opts.extraKeys, opts.checks);
  if (!targets.length) return null;
  const markId = `${issueId}:${(await sha256Hex(targets.map((t) => t.address).sort().join(','))).slice(0, 16)}`;
  if (!opts.force && (await store.wasNoted(inst.uuid, markId))) return null;
  const report = await enrich(targets, cachedCaller(env, store, inst, apiKey, deps), optionsFrom(inst.settings, opts.checks), deps.now());
  const sentry = new SentryClient(inst, store, creds(env), deps.fetch);
  await sentry.addNote(issueId, renderNote(report, { settingsHint: 'Update the key from the StalkChain settings link you saved at install time, or reinstall the integration.' }));
  await store.markNoted(inst.uuid, markId);
  return report;
}

// ---------- Setup and settings ----------

async function handleSetup(req: Request, env: Env, store: Store, deps: Deps): Promise<Response> {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const installationId = url.searchParams.get('installationId');
  const orgSlug = url.searchParams.get('orgSlug');
  if (!code || !installationId || !orgSlug) return html(renderErrorPage('Open this page from Sentry: Settings → Integrations → StalkChain → Install.', logoUrl(env)), 400);
  let grant;
  try {
    grant = await exchangeCode(sentryUrl(env), installationId, code, creds(env), deps.fetch);
  } catch (e) {
    console.error('setup: code exchange failed', e);
    return html(renderErrorPage('Sentry did not accept this installation code (it may have been used already). Reinstall the integration from Sentry.', logoUrl(env)), 400);
  }
  const manageToken = randomToken();
  const prev = await store.getInstallation(installationId);
  const inst: Installation = {
    uuid: installationId,
    orgSlug,
    apiBase: prev?.apiBase ?? sentryUrl(env),
    ...grant,
    stalkchainKey: prev?.stalkchainKey ?? null,
    manageTokenHash: await sha256Hex(manageToken),
    settings: prev?.settings ?? { ...DEFAULT_SETTINGS },
    createdAt: prev?.createdAt ?? new Date(deps.now()).toISOString(),
  };
  await store.putInstallation(inst);
  return html(renderSettingsPage({ installationId, manageToken, orgSlug, hasKey: !!inst.stalkchainKey, settings: inst.settings }, logoUrl(env)));
}

async function authorizeManage(store: Store, installation: string | null, token: string | null): Promise<Installation | null> {
  if (!installation || !token) return null;
  const inst = await store.getInstallation(installation);
  if (!inst) return null;
  return (await sha256Hex(token)) === inst.manageTokenHash ? inst : null;
}

async function handleSettingsGet(req: Request, env: Env, store: Store): Promise<Response> {
  const url = new URL(req.url);
  const token = url.searchParams.get('token');
  const inst = await authorizeManage(store, url.searchParams.get('installation'), token);
  if (!inst || !token) return html(renderErrorPage('This settings link is not valid. Use the link shown when you installed StalkChain, or reinstall the integration.', logoUrl(env)), 403);
  return html(renderSettingsPage({ installationId: inst.uuid, manageToken: token, orgSlug: inst.orgSlug, hasKey: !!inst.stalkchainKey, settings: inst.settings }, logoUrl(env)));
}

function balanceOf(me: Obj): string | null {
  const credits = obj(me.credits);
  const n = [me.balance, me.credits, credits.remaining, credits.balance, obj(me.data).credits].find((v) => typeof v === 'number');
  return typeof n === 'number' ? `${n.toLocaleString('en-US')} credits` : null;
}

async function handleSettingsPost(req: Request, env: Env, store: Store, deps: Deps): Promise<Response> {
  const form = await req.formData();
  const token = String(form.get('token') ?? '');
  const inst = await authorizeManage(store, String(form.get('installation') ?? ''), token);
  if (!inst) return html(renderErrorPage('This settings link is not valid. Reinstall the integration from Sentry.', logoUrl(env)), 403);
  const settings: Settings = {
    autoEnrich: form.get('autoEnrich') === '1',
    deployer: form.get('deployer') === '1',
    wallets: form.get('wallets') === '1',
    scanMessages: form.get('scanMessages') === '1',
    extraKeys: String(form.get('extraKeys') ?? '').slice(0, 500),
    maxAddresses: Math.min(10, Math.max(1, Number.parseInt(String(form.get('maxAddresses') ?? '3'), 10) || 3)),
  };
  const apiKey = String(form.get('apiKey') ?? '').trim();
  const again = (error: string) => html(renderSettingsPage({ installationId: inst.uuid, manageToken: token, orgSlug: inst.orgSlug, hasKey: !!inst.stalkchainKey, settings, error }, logoUrl(env)), 400);
  let balance: string | null = null;
  let sealed = inst.stalkchainKey;
  if (apiKey) {
    if (!/^sc_[A-Za-z0-9_-]{8,}$/.test(apiKey)) return again('That does not look like a StalkChain API key (it starts with sc_).');
    try {
      balance = balanceOf(await new StalkChain(apiKey, env.STALKCHAIN_BASE_URL ?? DEFAULT_BASE_URL, deps.fetch).me());
    } catch (e) {
      if (e instanceof StalkChainError && (e.status === 401 || e.status === 403)) return again('StalkChain rejected this key. Copy it again from data.stalkchain.com/dashboard.');
      console.error('settings: key check failed', e);
      return again('Could not reach StalkChain to check the key. Try again in a minute.');
    }
    sealed = await encryptSecret(apiKey, env.ENCRYPTION_KEY);
  }
  if (!sealed) return again('Enter your StalkChain API key.');
  const firstSave = !inst.stalkchainKey;
  const updated: Installation = { ...inst, stalkchainKey: sealed, settings };
  await store.putInstallation(updated);
  if (firstSave) {
    try {
      await new SentryClient(updated, store, creds(env), deps.fetch).verifyInstall();
    } catch (e) {
      // Only matters when "Verify Install" is on; the key is saved either way, so tell the user.
      console.error('settings: verify install failed', e);
      return again('Your key is saved, but Sentry did not confirm the installation. Reinstall StalkChain from Sentry if it still shows as pending.');
    }
  }
  return html(renderSavedPage(inst.orgSlug, sentryUrl(env), settingsUrl(env, inst.uuid, token), balance, logoUrl(env)));
}

// ---------- Webhooks ----------

async function handleWebhook(req: Request, env: Env, store: Store, ctx: ExecutionContext, deps: Deps): Promise<Response> {
  const raw = await req.text();
  if (!(await verifySentrySignature(raw, req.headers.get('sentry-hook-signature'), env.SENTRY_CLIENT_SECRET))) return json({ error: 'bad signature' }, 401);
  const resource = req.headers.get('sentry-hook-resource');
  const body = JSON.parse(raw) as Obj;
  const action = body.action;
  const uuid = String(obj(body.installation).uuid ?? '');
  const data = obj(body.data);

  if (resource === 'installation') {
    if (action === 'deleted' && uuid) await store.deleteInstallation(uuid);
    return json({ ok: true });
  }
  const inst = uuid ? await store.getInstallation(uuid) : null;
  if (!inst || !inst.stalkchainKey) return json({ ok: true, skipped: 'not set up' });

  // Sentry wants an answer within a second: the checks run after the response.
  const run = async (issueId: string, getEvent: (i: Installation) => Promise<Obj>, opts: { checks?: string; extraKeys?: string }, apiUrl: unknown) => {
    try {
      const base = apiBaseFrom(apiUrl, inst.apiBase);
      const current = base === inst.apiBase ? inst : { ...inst, apiBase: base };
      if (current !== inst) await store.putInstallation(current);
      await enrichIssue(env, store, current, issueId, await getEvent(current), deps, opts);
    } catch (e) {
      console.error(`webhook ${resource}: enrichment failed for issue ${issueId}`, e);
    }
  };

  if (resource === 'issue' && action === 'created') {
    const issue = obj(data.issue);
    if (!inst.settings.autoEnrich || typeof issue.id !== 'string') return json({ ok: true, skipped: 'auto-enrich off' });
    ctx.waitUntil(run(issue.id, (i) => new SentryClient(i, store, creds(env), deps.fetch).latestEvent(issue.id as string), {}, issue.url));
    return json({ ok: true });
  }

  if (resource === 'event_alert' && action === 'triggered') {
    const event = obj(data.event);
    const issueId = event.issue_id;
    if (typeof issueId !== 'string') return json({ ok: true, skipped: 'no issue' });
    const settings = Array.isArray(obj(data.issue_alert).settings) ? (obj(data.issue_alert).settings as Array<{ name?: string; value?: unknown }>) : [];
    const get = (n: string) => {
      const v = settings.find((s) => s.name === n)?.value;
      return typeof v === 'string' ? v : undefined;
    };
    ctx.waitUntil(run(issueId, async () => event, { checks: get('checks'), extraKeys: get('extra_keys') }, event.issue_url));
    return json({ ok: true });
  }

  return json({ ok: true, ignored: `${resource}.${String(action)}` });
}

// ---------- UI components ----------

async function readUi(req: Request, env: Env): Promise<Obj | null> {
  const raw = await req.text();
  if (!(await verifySentrySignature(raw, req.headers.get('sentry-app-signature'), env.SENTRY_CLIENT_SECRET))) return null;
  return raw ? (JSON.parse(raw) as Obj) : {};
}

async function installationForUi(store: Store, body: Obj): Promise<Installation | null | 'no-key'> {
  const uuid = typeof body.installationId === 'string' ? body.installationId : null;
  const inst = uuid ? await store.getInstallation(uuid) : null;
  if (!inst) return null;
  return inst.stalkchainKey ? inst : 'no-key';
}

const NOT_SET_UP = 'StalkChain is installed but has no API key yet. Open the settings link from the install page, or reinstall StalkChain to add your key.';

async function handleAlertSettings(req: Request, env: Env, store: Store): Promise<Response> {
  const body = await readUi(req, env);
  if (!body) return uiError('Invalid signature.', 401);
  const inst = await installationForUi(store, body);
  if (!inst) return uiError('Unknown StalkChain installation. Reinstall the integration.', 404);
  if (inst === 'no-key') return uiError(NOT_SET_UP);
  const fields = Array.isArray(body.fields) ? (body.fields as Array<{ name?: string; value?: unknown }>) : [];
  const extra = fields.find((f) => f.name === 'extra_keys')?.value;
  if (typeof extra === 'string' && extra.trim() && parseExtraKeys(extra).some((k) => k.role === 'unknown'))
    return uiError('Extra keys must look like `order.mint=token, buyer=wallet`.');
  return json({ ok: true });
}

async function handleIssueLink(req: Request, env: Env, store: Store, ctx: ExecutionContext, deps: Deps, mode: 'create' | 'link'): Promise<Response> {
  const body = await readUi(req, env);
  if (!body) return uiError('Invalid signature.', 401);
  const inst = await installationForUi(store, body);
  if (!inst) return uiError('Unknown StalkChain installation. Reinstall the integration.', 404);
  if (inst === 'no-key') return uiError(NOT_SET_UP);
  const issueId = typeof body.issueId === 'string' ? body.issueId : String(body.issueId ?? '');
  const fields = obj(body.fields);
  const checks = typeof fields.checks === 'string' ? fields.checks : undefined;
  const typed = typeof fields.address === 'string' ? fields.address : '';
  const role: Role = (typeof fields.role === 'string' && (fields.role === 'token' || fields.role === 'wallet') ? fields.role : 'unknown') as Role;

  let targets: Target[] = parseAddresses(typed, role, inst.settings.maxAddresses);
  if (!targets.length && mode === 'link') return uiError('Enter a Solana token mint or wallet address.');
  const sentry = new SentryClient(inst, store, creds(env), deps.fetch);
  if (!targets.length) {
    try {
      targets = targetsFor(await sentry.latestEvent(issueId), inst.settings, undefined, checks);
    } catch (e) {
      console.error('issue-link: latest event failed', e);
      return uiError('Could not read this issue from Sentry. Try again, or enter the address.', 502);
    }
    if (!targets.length) return uiError('No Solana mint or wallet found on this issue. Enter the address, or tag events with token.mint / wallet.');
  }

  const apiKey = (await apiKeyOf(env, inst))!;
  const reportId = randomToken();
  const reportUrl = `${publicUrl(env)}/r/${reportId}`;
  const issueUrl = typeof body.webUrl === 'string' ? body.webUrl : null;
  await store.putReport(reportId, { status: 'pending', issueUrl, report: null });

  const job = (async () => {
    const report = await enrich(targets, cachedCaller(env, store, inst, apiKey, deps), optionsFrom(inst.settings, checks), deps.now());
    await store.putReport(reportId, { status: 'done', issueUrl, report });
    if (issueId) await sentry.addNote(issueId, renderNote(report, { reportUrl })).catch((e) => console.error('issue-link: note failed', e));
    return report;
  })();
  // Answer Sentry quickly: the report page fills in when the checks finish.
  ctx.waitUntil(job.catch((e) => console.error('issue-link: enrichment failed', e)));
  await Promise.race([job.catch(() => null), new Promise((r) => setTimeout(r, 4000))]);

  const first = targets[0]!;
  return json({ webUrl: reportUrl, project: 'StalkChain', identifier: targets.length > 1 ? `${short(first.address)}+${targets.length - 1}` : short(first.address) });
}

async function handleReport(id: string, env: Env, store: Store): Promise<Response> {
  if (!/^[A-Za-z0-9_-]{16,32}$/.test(id)) return html(renderErrorPage('Report not found.', logoUrl(env)), 404);
  const stored = await store.getReport(id);
  if (!stored) return html(renderErrorPage('This report has expired or does not exist.', logoUrl(env)), 404);
  return html(renderReportPage(stored.report, stored.issueUrl, logoUrl(env)));
}

// ---------- Router ----------

export async function handle(req: Request, env: Env, ctx: ExecutionContext, deps: Deps = defaultDeps): Promise<Response> {
  const url = new URL(req.url);
  const store = new Store(env.STORE);
  const route = `${req.method} ${url.pathname.replace(/\/+$/, '') || '/'}`;
  try {
    switch (route) {
      case 'GET /':
        return html(renderLandingPage(`${sentryUrl(env)}/sentry-apps/${env.SENTRY_APP_SLUG ?? 'stalkchain'}/external-install/`, logoUrl(env)));
      case 'GET /health':
        return json({ ok: true });
      case 'GET /logo.png':
        return new Response(Uint8Array.from(atob(LOGO_PNG_BASE64), (c) => c.charCodeAt(0)), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' } });
      case 'GET /setup':
        return await handleSetup(req, env, store, deps);
      case 'GET /settings':
        return await handleSettingsGet(req, env, store);
      case 'POST /settings':
        return await handleSettingsPost(req, env, store, deps);
      case 'POST /webhook':
        return await handleWebhook(req, env, store, ctx, deps);
      case 'POST /sentry/alert-action':
        return await handleAlertSettings(req, env, store);
      case 'POST /sentry/issue-link/create':
        return await handleIssueLink(req, env, store, ctx, deps, 'create');
      case 'POST /sentry/issue-link/link':
        return await handleIssueLink(req, env, store, ctx, deps, 'link');
    }
    const report = /^GET \/r\/([^/]+)$/.exec(route);
    if (report) return await handleReport(report[1]!, env, store);
    return json({ error: 'not found' }, 404);
  } catch (e) {
    console.error(`${route} failed`, e);
    return json({ error: 'internal error' }, 500);
  }
}

export default {
  fetch: (req: Request, env: Env, ctx: ExecutionContext) => handle(req, env, ctx),
} satisfies ExportedHandler<Env>;
