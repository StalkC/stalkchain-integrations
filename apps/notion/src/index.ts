import { safeEqual } from './crypto';
import { landingPage, messagePage, settingsPage } from './html';
import { ensureDatabases, listSharedPages, notionClient, withNotion } from './notion';
import { createTraderReport, processReportRequests } from './reports';
import { StalkChain, StalkChainError } from './stalkchain';
import {
  consumeOAuthState,
  createOAuthState,
  createSession,
  deleteInstallation,
  getInstallation,
  getSession,
  listWorkspaceIds,
  putInstallation,
  seal,
  unseal,
  type Env,
  type Installation,
  type Session,
} from './store';
import { fullRefreshDue, refreshWatchlist } from './watchlist';

export type { Env } from './store';

const COOKIE = '__Host-sc_session';

const html = (body: string, status = 200, headers: Record<string, string> = {}) =>
  new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self' https://api.notion.com; frame-ancestors 'none'",
      'Referrer-Policy': 'no-referrer',
      ...headers,
    },
  });

const redirect = (location: string, headers: Record<string, string> = {}) => new Response(null, { status: 302, headers: { Location: location, ...headers } });

export const redirectUri = (env: Env) => `${env.PUBLIC_URL.replace(/\/+$/, '')}/oauth/callback`;

export function authorizeUrl(env: Env, state: string): string {
  const u = new URL('https://api.notion.com/v1/oauth/authorize');
  u.searchParams.set('client_id', env.NOTION_CLIENT_ID);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('owner', 'user');
  u.searchParams.set('redirect_uri', redirectUri(env));
  u.searchParams.set('state', state);
  return u.toString();
}

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get('Cookie') ?? '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

async function oauthCallback(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  if (url.searchParams.get('error')) return html(messagePage('Not connected', 'Notion access was not granted, so nothing was installed.'), 400);
  const code = url.searchParams.get('code');
  if (!code) return html(messagePage('Not connected', 'Missing authorization code.'), 400);
  // Installs started from the Notion Marketplace carry no state; installs started here must carry ours.
  const state = url.searchParams.get('state');
  if (state && !(await consumeOAuthState(env, state))) return html(messagePage('Not connected', 'This sign-in link expired. Start again.'), 400);

  const tok = await notionClient().oauth.token({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri(env),
    client_id: env.NOTION_CLIENT_ID,
    client_secret: env.NOTION_CLIENT_SECRET,
  });

  const existing = await getInstallation(env, tok.workspace_id);
  const inst: Installation = {
    workspaceId: tok.workspace_id,
    workspaceName: tok.workspace_name,
    botId: tok.bot_id,
    notionTokenEnc: await seal(env, tok.access_token),
    notionRefreshEnc: 'refresh_token' in tok && tok.refresh_token ? await seal(env, tok.refresh_token) : null,
    stalkchainKeyEnc: existing?.stalkchainKeyEnc ?? null,
    stalkchainKeyHint: existing?.stalkchainKeyHint ?? null,
    parentPageId: existing?.parentPageId ?? null,
    watchlistDatabaseId: existing?.watchlistDatabaseId ?? null,
    watchlistDataSourceId: existing?.watchlistDataSourceId ?? null,
    reportsDatabaseId: existing?.reportsDatabaseId ?? null,
    reportsDataSourceId: existing?.reportsDataSourceId ?? null,
    refreshHours: existing?.refreshHours ?? 24,
    lastFullRefresh: existing?.lastFullRefresh ?? null,
    installedAt: existing?.installedAt ?? new Date().toISOString(),
  };
  await putInstallation(env, inst);

  // The listing's template ("Notion URL for optional template") is duplicated on install: build the databases there.
  const templateId = 'duplicated_template_id' in tok ? tok.duplicated_template_id : null;
  if (templateId && !inst.watchlistDataSourceId) await ensureDatabases(env, inst, templateId);

  const sid = await createSession(env, inst.workspaceId);
  return redirect('/settings', { 'Set-Cookie': `${COOKIE}=${sid}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=3600` });
}

async function renderSettings(env: Env, inst: Installation, session: Session, flash?: { ok: boolean; message: string }, status = 200) {
  const pages = await withNotion(env, inst, listSharedPages);
  return html(settingsPage(inst, session.csrf, pages, flash), status);
}

const errorMessage = (err: unknown) =>
  err instanceof StalkChainError
    ? `StalkChain: ${err.message}${err.nextSteps[0] ? ` ${err.nextSteps[0]}` : ''}`
    : err instanceof Error
      ? err.message
      : String(err);

async function settingsPost(req: Request, env: Env, inst: Installation, session: Session, action: string): Promise<Response> {
  const form = await req.formData();
  const csrf = String(form.get('csrf') ?? '');
  if (!safeEqual(csrf, session.csrf)) return html(messagePage('Expired', 'This form expired. Reload settings and try again.'), 403);

  try {
    switch (action) {
      case 'key': {
        const key = String(form.get('key') ?? '').trim();
        if (!/^sc_[A-Za-z0-9_-]{8,}$/.test(key)) return renderSettings(env, inst, session, { ok: false, message: 'That does not look like a StalkChain key (sc_...).' }, 400);
        await new StalkChain(key, env.STALKCHAIN_BASE_URL).me(); // free; throws 401 on a bad key
        inst.stalkchainKeyEnc = await seal(env, key);
        inst.stalkchainKeyHint = key.slice(-4);
        await putInstallation(env, inst);
        return renderSettings(env, inst, session, { ok: true, message: 'Key checked and saved.' });
      }
      case 'page': {
        const pageId = String(form.get('page') ?? '');
        if (!/^[0-9a-f-]{32,36}$/i.test(pageId)) return renderSettings(env, inst, session, { ok: false, message: 'Pick a page.' }, 400);
        await ensureDatabases(env, inst, pageId);
        return renderSettings(env, inst, session, { ok: true, message: 'Watchlist and trader reports databases are ready in that page.' });
      }
      case 'schedule': {
        const hours = Number(form.get('hours'));
        if (![0, 1, 6, 24].includes(hours)) return renderSettings(env, inst, session, { ok: false, message: 'Pick an interval.' }, 400);
        inst.refreshHours = hours as Installation['refreshHours'];
        await putInstallation(env, inst);
        return renderSettings(env, inst, session, { ok: true, message: 'Schedule saved.' });
      }
      case 'refresh': {
        const s = await refreshWatchlist(env, inst, false);
        const msg = `Refreshed ${s.refreshed} rows, ${s.failed} failed, ${s.skipped} without an address.${s.stoppedReason ? ` Stopped: ${s.stoppedReason}` : ''}`;
        return renderSettings(env, inst, session, { ok: !s.failed && !s.stoppedReason, message: msg });
      }
      case 'report': {
        const url = await createTraderReport(env, inst, String(form.get('handle') ?? ''));
        return renderSettings(env, inst, session, { ok: true, message: `Report written: ${url}` });
      }
      case 'disconnect': {
        const token = await unseal(env, inst.notionTokenEnc);
        await notionClient().oauth.revoke({ token, client_id: env.NOTION_CLIENT_ID, client_secret: env.NOTION_CLIENT_SECRET });
        await deleteInstallation(env, inst.workspaceId);
        return html(messagePage('Disconnected', 'Your StalkChain key and settings were deleted and Notion access was revoked.', true), 200, {
          'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
        });
      }
      default:
        return new Response('Not found', { status: 404 });
    }
  } catch (err) {
    return renderSettings(env, inst, session, { ok: false, message: errorMessage(err) }, 400);
  }
}

export async function handleFetch(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;

  if (req.method === 'GET' && path === '/') return html(landingPage());
  if (req.method === 'GET' && path === '/healthz') return new Response('ok');
  if (req.method === 'GET' && path === '/oauth/start') return redirect(authorizeUrl(env, await createOAuthState(env)));
  if (req.method === 'GET' && path === '/oauth/callback') return oauthCallback(req, env);

  if (path === '/settings' || path.startsWith('/settings/')) {
    const sid = readCookie(req, COOKIE);
    const session = sid ? await getSession(env, sid) : null;
    const inst = session ? await getInstallation(env, session.workspaceId) : null;
    // Notion OAuth is the sign-in: no session means "connect (again) through Notion".
    if (!session || !inst) return redirect('/oauth/start');
    if (req.method === 'GET' && path === '/settings') return renderSettings(env, inst, session);
    if (req.method === 'POST' && path.startsWith('/settings/')) return settingsPost(req, env, inst, session, path.slice('/settings/'.length));
  }
  return new Response('Not found', { status: 404 });
}

/** Cron: requested reports, ticked rows, then full refreshes that are due. One workspace failing never blocks the others. */
export async function handleScheduled(env: Env, now = Date.now()): Promise<void> {
  for (const id of await listWorkspaceIds(env)) {
    const inst = await getInstallation(env, id);
    if (!inst?.stalkchainKeyEnc) continue;
    try {
      await processReportRequests(env, inst);
      if (fullRefreshDue(inst, now)) await refreshWatchlist(env, inst, false);
      else await refreshWatchlist(env, inst, true);
    } catch (err) {
      console.error(`workspace ${id}: ${errorMessage(err)}`);
    }
  }
}

export default {
  fetch: async (req, env) => {
    try {
      return await handleFetch(req, env);
    } catch (err) {
      console.error(errorMessage(err));
      return html(messagePage('Something went wrong', errorMessage(err)), 500);
    }
  },
  scheduled: (_event, env, ctx) => ctx.waitUntil(handleScheduled(env)),
} satisfies ExportedHandler<Env>;
