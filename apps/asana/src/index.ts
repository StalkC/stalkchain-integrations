import { authorizeUrl, exchangeCode } from './asana';
import {
  handleFormMetadata,
  handleFormSubmit,
  handleLookupAttach,
  handleTypeahead,
  handleWidget,
} from './components';
import { randomId } from './crypto';
import type { Env } from './env';
import { connectKeyPage, deniedPage, errorPage, landingPage, successPage } from './html';
import { CORS_HEADERS, errorJson, html, json } from './http';
import { externalUrl, parseInput } from './resource';
import { type RuleKind, handleRuleChange, handleRuleMetadata, handleRuleSubmit, handleRunAction } from './rules';
import { verifyAsanaRequest } from './signature';
import { StalkChain, StalkChainError } from './stalkchain';
import { getJson, putJson, saveStalkChainKey } from './store';

export type { Env } from './env';

type Signed = (env: Env, data: Record<string, unknown>) => Promise<Response> | Response;

/** App component endpoints. Every one verifies x-asana-request-signature and expires_at first. */
const SIGNED: Record<string, Signed> = {
  'GET /widget': handleWidget,
  'GET /lookup/typeahead': handleTypeahead,
  'POST /lookup/attach': handleLookupAttach,
  'GET /form/metadata': (env) => handleFormMetadata(env),
  'POST /form/submit': handleFormSubmit,
};
for (const kind of ['research', 'alerts'] as RuleKind[]) {
  SIGNED[`GET /rule/${kind}/metadata`] = (env, d) => handleRuleMetadata(env, kind, d);
  SIGNED[`POST /rule/${kind}/change`] = (env) => handleRuleChange(env, kind);
  SIGNED[`POST /rule/${kind}/submit`] = (env, d) => handleRuleSubmit(env, kind, d);
  SIGNED[`POST /rule/${kind}/run`] = (env, d) => handleRunAction(env, kind, d);
}

interface SetupSession {
  userGid: string;
  name?: string;
  workspace?: string;
}

/** Authentication URL configured in the Asana developer console: starts Asana OAuth. */
async function startAuth(env: Env, url: URL): Promise<Response> {
  const state = randomId();
  const workspace = url.searchParams.get('workspace') ?? undefined;
  await putJson(env, `state:${state}`, { workspace }, 600);
  return Response.redirect(authorizeUrl(env, state), 302);
}

async function oauthCallback(env: Env, url: URL): Promise<Response> {
  const state = url.searchParams.get('state') ?? '';
  const saved = state ? await getJson<{ workspace?: string }>(env, `state:${state}`) : null;
  if (!saved) return html(errorPage('This sign-in link expired or was not started here. Close this window and try again.'), 422);
  await env.STORE.delete(`state:${state}`);
  if (url.searchParams.get('error')) return html(deniedPage());
  const code = url.searchParams.get('code');
  if (!code) return html(errorPage('Asana did not return an authorization code.'), 400);

  const { userGid, name } = await exchangeCode(env, code);
  const session = randomId();
  await putJson(env, `setup:${session}`, { userGid, name, workspace: saved.workspace } satisfies SetupSession, 900);
  return html(connectKeyPage({ session, name, workspace: saved.workspace }));
}

/** POST /connect: validate the StalkChain key (GET /api/v1/me, free) and store it encrypted. */
async function connectKey(env: Env, request: Request): Promise<Response> {
  const form = await request.formData();
  const session = String(form.get('session') ?? '');
  const setup = session ? await getJson<SetupSession>(env, `setup:${session}`) : null;
  if (!setup) return html(errorPage('This setup window expired. Close it and connect StalkChain again from Asana.'), 400);

  const apiKey = String(form.get('api_key') ?? '').trim();
  const again = (error: string, status = 400) =>
    html(connectKeyPage({ session, name: setup.name, workspace: setup.workspace, error }), status);
  if (!/^sc_[A-Za-z0-9_-]{8,}$/.test(apiKey)) return again('That does not look like a StalkChain key. Keys start with sc_.');

  try {
    await new StalkChain(apiKey, env.STALKCHAIN_BASE_URL).me();
  } catch (err) {
    if (err instanceof StalkChainError && (err.status === 401 || err.status === 403)) {
      return again('StalkChain did not accept this key. Copy it again from data.stalkchain.com/dashboard.');
    }
    return again('Could not reach StalkChain to check the key. Try again in a minute.', 502);
  }

  const share = form.get('share') === '1' ? setup.workspace : undefined;
  await saveStalkChainKey(env, setup.userGid, apiKey, share);
  await env.STORE.delete(`setup:${session}`);
  return html(successPage());
}

export async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });

  const signed = SIGNED[`${request.method} ${path}`];
  if (signed) {
    const verified = await verifyAsanaRequest(request, env.ASANA_CLIENT_SECRET);
    if (!verified.ok) return errorJson(verified.error, verified.status);
    return signed(env, verified.data);
  }

  if (request.method === 'GET') {
    if (path === '/') return html(landingPage());
    if (path === '/health') return json({ ok: true });
    if (path === '/auth') return startAuth(env, url);
    if (path === '/oauth/callback') return oauthCallback(env, url);
    if (path.startsWith('/r/')) {
      const r = parseInput(`${env.APP_ORIGIN}${path}`, env.APP_ORIGIN);
      return r ? Response.redirect(externalUrl(r), 302) : new Response('Not found', { status: 404 });
    }
  }
  if (request.method === 'POST' && path === '/connect') return connectKey(env, request);
  return new Response('Not found', { status: 404 });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await handle(request, env);
    } catch (err) {
      console.error(err);
      return errorJson('StalkChain for Asana hit an internal error. Try again.', 500);
    }
  },
} satisfies ExportedHandler<Env>;
