import { handleConnect } from './connect';
import type { Env } from './env';
import { handleInteraction, installUrl, type Interaction } from './interactions';
import { deleteKey } from './keys';
import { landingPage, setupPage } from './pages';
import { verifiedBody } from './verify';

interface WebhookEvent {
  /** 0 PING, 1 event. */
  type: number;
  event?: { type: string; data?: { user?: { id: string } } };
}

/** Discord webhook events: someone removed the app from their account, so forget their key. */
async function handleEvent(payload: WebhookEvent, env: Env): Promise<Response> {
  const userId = payload.event?.data?.user?.id;
  if (payload.event?.type === 'APPLICATION_DEAUTHORIZED' && userId) await deleteKey(env, `user:${userId}`);
  return new Response(null, { status: 204 });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname, origin } = new URL(request.url);
    switch (`${request.method} ${pathname}`) {
      case 'GET /':
        return landingPage();
      case 'GET /setup':
        return setupPage();
      case 'GET /health':
        return new Response('ok');
      case 'GET /install':
        return Response.redirect(installUrl(env), 302);
      case 'GET /connect':
      case 'POST /connect':
        return handleConnect(request, env);
      case 'POST /interactions':
      case 'POST /events': {
        const body = await verifiedBody(request, env.DISCORD_PUBLIC_KEY);
        if (body === undefined) return new Response('Invalid request signature', { status: 401 });
        return pathname === '/interactions'
          ? handleInteraction(JSON.parse(body) as Interaction, env, ctx, origin)
          : handleEvent(JSON.parse(body) as WebhookEvent, env);
      }
      default:
        return new Response('Not found', { status: 404 });
    }
  },
} satisfies ExportedHandler<Env>;
