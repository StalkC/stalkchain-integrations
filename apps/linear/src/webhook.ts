import { LinearWebhookClient } from '@linear/sdk/webhooks';
import { Buffer } from 'node:buffer';
import { itemsFromWebhook } from './alerts';
import { timingSafeEqual } from './crypto';
import type { Deps } from './deps';
import { extractMentions } from './mentions';
import { createIssues, enrichIssue, ready } from './sync';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

export const MAX_BODY_BYTES = 256 * 1024;

/**
 * Linear webhook: verify Linear-Signature (HMAC-SHA256 of the raw body) and the signed
 * webhookTimestamp (within 60 s) with @linear/sdk, answer 200 at once, and do the work in waitUntil
 * because Linear gives up after 5 seconds.
 */
export async function handleLinearWebhook(req: Request, deps: Deps, ctx: Pick<ExecutionContext, 'waitUntil'>): Promise<Response> {
  const signature = req.headers.get('linear-signature');
  if (!signature) return new Response('missing signature', { status: 400 });
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return new Response('too large', { status: 413 });
  let payload: Obj;
  try {
    payload = new LinearWebhookClient(deps.env.LINEAR_WEBHOOK_SECRET).parseData(Buffer.from(raw), signature) as unknown as Obj;
  } catch {
    return new Response('invalid signature', { status: 401 });
  }

  // Linear may resend a delivery; process each once.
  const delivery = req.headers.get('linear-delivery');
  if (delivery) {
    if (await deps.store.seen(`delivery:${delivery}`)) return new Response('ok');
    await deps.store.markSeen(`delivery:${delivery}`, 60 * 60);
  }

  const orgId = typeof payload.organizationId === 'string' ? payload.organizationId : undefined;
  if (!orgId) return new Response('ok');

  if (payload.type === 'OAuthApp' && payload.action === 'revoked') {
    await deps.store.deleteOrg(orgId);
    return new Response('ok');
  }

  const work = routeEvent(deps, orgId, payload);
  if (work) ctx.waitUntil(work.catch((err) => console.error('linear webhook work failed', orgId, err)));
  return new Response('ok');
}

/** The issue id and text to scan for a Linear event, or null when the event is not one we act on. */
export function textForEvent(payload: Obj): { issueId: string; text: string } | null {
  const data = isObj(payload.data) ? payload.data : undefined;
  if (!data) return null;
  if (payload.type === 'Issue' && typeof data.id === 'string') {
    if (payload.action === 'create') return { issueId: data.id, text: `${data.title ?? ''}\n${data.description ?? ''}` };
    if (payload.action === 'update') {
      const from = isObj(payload.updatedFrom) ? payload.updatedFrom : {};
      if (!('title' in from) && !('description' in from)) return null;
      return { issueId: data.id, text: `${data.title ?? ''}\n${data.description ?? ''}` };
    }
  }
  if (payload.type === 'Comment' && payload.action === 'create' && typeof data.issueId === 'string') {
    return { issueId: data.issueId, text: String(data.body ?? '') };
  }
  return null;
}

function routeEvent(deps: Deps, orgId: string, payload: Obj): Promise<void> | null {
  const target = textForEvent(payload);
  if (!target) return null;
  const mentions = extractMentions(target.text);
  if (!mentions.length) return null;
  return (async () => {
    const org = await deps.store.getOrg(orgId);
    if (!org || !org.enrich) return;
    // Ignore what the app itself wrote (its own comments mention the mint).
    const actor = isObj(payload.actor) ? payload.actor : undefined;
    if (actor && actor.id === org.appUserId) return;
    const r = await ready(deps, org);
    if (!r) return;
    await enrichIssue(deps, r, target.issueId, mentions);
  })();
}

/**
 * POST /alerts/<orgId> with `Authorization: Bearer <ingest token>`: for forwarders (n8n, Zapier, a
 * script) that push StalkChain alerts or feed items. Body: one alert, a list, or a tool result.
 */
export async function handleAlertIngest(req: Request, deps: Deps, orgId: string): Promise<Response> {
  const org = await deps.store.getOrg(orgId);
  const auth = req.headers.get('authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!org || !token || !timingSafeEqual(token, org.ingestToken)) return Response.json({ error: 'unauthorized' }, { status: 401 });
  if (!org.teamId) return Response.json({ error: 'pick a Linear team in settings first' }, { status: 409 });
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return Response.json({ error: 'too large' }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: 'body must be JSON' }, { status: 400 });
  }
  const items = itemsFromWebhook(body);
  if (!items.length) return Response.json({ error: 'no alerts in body (need eventId, or id + kind + firedAt)' }, { status: 422 });
  const r = await ready(deps, org);
  if (!r) return Response.json({ error: 'workspace needs to reconnect Linear or add a StalkChain key' }, { status: 409 });
  const created = await createIssues(deps, r, items);
  return Response.json({ received: items.length, created });
}
