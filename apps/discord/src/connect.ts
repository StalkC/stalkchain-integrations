// The connect page. A StalkChain key is a credential, so it is typed into this HTTPS page and never
// into Discord. `/stalkchain connect` gives the user a private link that carries a sealed ticket.
import { decryptSecret, encryptSecret } from './crypto';
import type { Env } from './env';
import { saveKey, type Owner } from './keys';
import { connectedPage, connectPage, expiredPage } from './pages';
import { StalkChain, StalkChainError } from './stalkchain';

export interface Ticket {
  owner: Owner;
  /** Discord username of whoever ran the command; shown on the page so nobody connects a key for a stranger. */
  username: string;
  /** Unix ms. */
  expiresAt: number;
}

const TICKET_CONTEXT = 'connect-link';
export const TICKET_MINUTES = 10;
const API_KEY_PATTERN = /^sc_[A-Za-z0-9_-]{8,200}$/;

export async function connectUrl(env: Env, origin: string, owner: Owner, username: string): Promise<string> {
  const ticket: Ticket = { owner, username, expiresAt: Date.now() + TICKET_MINUTES * 60_000 };
  const sealed = await encryptSecret(env.SETTINGS_ENCRYPTION_KEY, JSON.stringify(ticket), TICKET_CONTEXT);
  return `${origin}/connect?t=${encodeURIComponent(sealed)}`;
}

async function openTicket(env: Env, sealed: string): Promise<Ticket | undefined> {
  try {
    const ticket = JSON.parse(await decryptSecret(env.SETTINGS_ENCRYPTION_KEY, sealed, TICKET_CONTEXT)) as Ticket;
    return ticket.expiresAt > Date.now() ? ticket : undefined;
  } catch {
    // Not a ticket this Worker sealed: same page as an expired one.
    return undefined;
  }
}

/** Checks the key with StalkChain's free balance endpoint. Returns what is wrong with it, if anything. */
async function keyProblem(env: Env, apiKey: string): Promise<string | undefined> {
  if (!API_KEY_PATTERN.test(apiKey)) return 'StalkChain keys start with sc_. Copy the whole key.';
  try {
    await new StalkChain(apiKey, env.STALKCHAIN_BASE_URL).me();
    return undefined;
  } catch (e) {
    return e instanceof StalkChainError && (e.status === 401 || e.status === 403)
      ? 'StalkChain did not accept this key. It may have been revoked.'
      : 'Could not reach StalkChain to check the key. Try again.';
  }
}

export async function handleConnect(request: Request, env: Env): Promise<Response> {
  if (request.method === 'GET') {
    const sealed = new URL(request.url).searchParams.get('t') ?? '';
    const ticket = await openTicket(env, sealed);
    return ticket ? connectPage(ticket, sealed) : expiredPage();
  }
  // Only this page's own form posts here, always url-encoded. Anything else would make formData() throw.
  if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) {
    return new Response('Expected a form', { status: 415 });
  }
  const form = await request.formData();
  const sealed = String(form.get('t') ?? '');
  const ticket = await openTicket(env, sealed);
  if (!ticket) return expiredPage();
  const apiKey = String(form.get('api_key') ?? '').trim();
  const problem = await keyProblem(env, apiKey);
  if (problem) return connectPage(ticket, sealed, problem);
  await saveKey(env, ticket.owner, apiKey);
  return connectedPage(ticket);
}
