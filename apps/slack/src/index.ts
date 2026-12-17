import { pollAllTeams } from './alerts';
import { createApp, ROUTES } from './app';
import type { Env } from './env';

function landingPage(): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>StalkChain for Slack</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;background:#0b0f14;color:#e6edf3;max-width:640px;margin:10vh auto;padding:0 24px;line-height:1.6}
a.btn{display:inline-block;background:#4a154b;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600}a{color:#7cc4ff}code{background:#161b22;padding:2px 6px;border-radius:4px}</style></head>
<body><h1>StalkChain for Slack</h1>
<p>Smart-money crypto research in your channels: <code>/stalkchain token</code>, <code>/stalkchain trader</code>, <code>/stalkchain wallet</code>, cards on token links, and your StalkChain alerts in the channel you choose.</p>
<p><a class="btn" href="${ROUTES.oauth.start}">Add to Slack</a></p>
<p>After installing, open the StalkChain app's Home tab and connect your API key from <a href="https://data.stalkchain.com/dashboard">data.stalkchain.com/dashboard</a>.</p>
<p><a href="https://data.stalkchain.com/privacy">Privacy</a> · <a href="https://data.stalkchain.com/terms">Terms</a> · <a href="mailto:support@stalkchain.com">support@stalkchain.com</a></p>
</body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/') return landingPage();
    if (request.method === 'GET' && pathname === '/health') return new Response('ok');
    return createApp(env).run(request, ctx);
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(pollAllTeams(env).then((r) => console.log(`alert poll: ${JSON.stringify(r)}`)));
  },
} satisfies ExportedHandler<Env>;
