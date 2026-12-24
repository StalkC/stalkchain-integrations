// The few web pages this Worker serves: landing, setup guide, and the connect form.
import type { Ticket } from './connect';
import { html } from './format';

const FOOTER = `<footer><a href="https://stalkchain.com">StalkChain</a> · <a href="/setup">Setup guide</a> · <a href="https://data.stalkchain.com/privacy">Privacy</a> · <a href="https://data.stalkchain.com/terms">Terms</a> · <a href="mailto:support@stalkchain.com">support@stalkchain.com</a></footer>`;

function page(title: string, body: string, status = 200): Response {
  const doc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${html(title)}</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;background:#0b0f14;color:#e6edf3;max-width:680px;margin:8vh auto;padding:0 24px;line-height:1.6}
a{color:#7cc4ff}h2{margin-top:2em}code{background:#161b22;padding:2px 6px;border-radius:4px;overflow-wrap:anywhere}li{margin:.4em 0}
.btn{display:inline-block;background:#2d5be3;color:#fff;padding:12px 20px;border:0;border-radius:8px;text-decoration:none;font:600 1rem system-ui;cursor:pointer}
label{display:block;font-weight:600;margin:1.5em 0 .4em}input{width:100%;box-sizing:border-box;padding:12px;font:1rem ui-monospace,monospace;background:#161b22;color:#e6edf3;border:1px solid #6e7681;border-radius:8px;margin-bottom:1em}
.note{background:#161b22;border-left:4px solid #d29922;padding:12px 16px}.error{background:#161b22;border-left:4px solid #f85149;padding:12px 16px}
footer{margin-top:4em;font-size:.9rem;color:#9da7b3}</style></head>
<body>${body}${FOOTER}</body></html>`;
  return new Response(doc, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // Connect links carry a ticket: keep it out of caches and Referer headers, and the form out of frames.
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

export function landingPage(): Response {
  return page(
    'StalkChain for Discord',
    `<h1>StalkChain for Discord</h1>
<p>Check a token, open a wallet or see who the best traders are without leaving the chat. Read-only crypto research: it never trades, never asks for a wallet and cannot read your messages.</p>
<p><a class="btn" href="/install">Add to Discord</a></p>
<p>New here? The <a href="/setup">setup guide</a> takes about two minutes.</p>`,
  );
}

export function setupPage(): Response {
  return page(
    'Set up StalkChain for Discord',
    `<h1>Set up StalkChain for Discord</h1>
<ol>
<li><a href="/install">Add StalkChain</a> to a server (you need Manage Server there) or to your own account.</li>
<li>Create a StalkChain API key at <a href="https://data.stalkchain.com/dashboard">data.stalkchain.com/dashboard</a>. It starts with <code>sc_</code>.</li>
<li>In Discord, run <code>/stalkchain connect</code>. Choose <b>This server</b> to let everyone there use the key, or <b>Just me</b> for your own lookups anywhere.</li>
<li>Open the private link the bot gives you and paste the key on that page. Never paste a key into Discord.</li>
<li>Try <code>/stalkchain token address:DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263</code>. A new key can take up to a minute to start working.</li>
</ol>
<h2>Commands</h2>
<ul>
<li><code>/stalkchain token</code>: quality card for a Solana mint (250 credits), or price and market cap for a 0x token (250 credits)</li>
<li><code>/stalkchain wallet</code>: what a Solana or EVM wallet holds (250 credits)</li>
<li><code>/stalkchain trader</code>: one tracked trader's record (1,000 credits)</li>
<li><code>/stalkchain traders</code>: the most profitable tracked traders (250 credits)</li>
<li><code>/stalkchain smart-money</code>: tokens several tracked traders just bought (125 credits)</li>
<li><code>/stalkchain status</code>, <code>/stalkchain disconnect</code>, <code>/stalkchain help</code>: free</li>
</ul>
<p>Answers are posted in the channel. Add <code>private:True</code> to see one alone. The app is free; lookups spend the connected key's StalkChain credits, and the prices above can change.</p>
<h2>Who can spend the server's credits</h2>
<p>Everyone who can use the command. To limit it to a role or channel, open <b>Server Settings → Integrations → StalkChain</b>. If someone has connected their own key, their lookups use that key instead.</p>
<h2 id="privacy">What the app stores</h2>
<p>Your API key, encrypted, with the ID of the server or Discord user it belongs to. Nothing else: no messages, no member lists, no lookup history in this app. StalkChain receives the address or handle you look up.</p>
<p>Run <code>/stalkchain disconnect</code> to delete a key. Do this before removing the app from a server, because Discord does not tell us about removals. Keys unused for 90 days are deleted automatically.</p>
<h2>If something goes wrong</h2>
<ul>
<li><b>"Connect a StalkChain API key first"</b>: no key is connected for you or this server. Run <code>/stalkchain connect</code>.</li>
<li><b>"StalkChain rejected this server's API key"</b>: the key was revoked. Connect a new one.</li>
<li><b>"Out of credits"</b>: the key's owner can check the balance on the StalkChain dashboard.</li>
<li><b>The command does not appear</b>: restart Discord, then check the Integrations settings above.</li>
</ul>
<h2 id="support">Support</h2>
<p>Write to <a href="mailto:support@stalkchain.com">support@stalkchain.com</a>, also to report a problem or misuse. StalkChain shows market data, not financial advice.</p>`,
  );
}

const isServer = (ticket: Ticket) => ticket.owner.startsWith('guild:');

export function connectPage(ticket: Ticket, sealed: string, problem?: string): Response {
  const target = isServer(ticket)
    ? `This connects a key for a <b>Discord server</b>. Everyone there can run lookups with its credits.`
    : `This connects a key for the Discord user <b>@${html(ticket.username)}</b> only.`;
  return page(
    'Connect StalkChain to Discord',
    `<h1>Connect your StalkChain API key</h1>
<p>${target}</p>
<p class="note">This link was made by <b>@${html(ticket.username)}</b> on Discord. If that is not you, close this page: they would be able to spend your credits.</p>
${problem ? `<p class="error" role="alert">${html(problem)}</p>` : ''}
<form method="post" action="/connect">
<input type="hidden" name="t" value="${html(sealed)}">
<label for="api_key">StalkChain API key</label>
<input id="api_key" name="api_key" type="password" placeholder="sc_..." autocomplete="off" required autofocus>
<button class="btn">Connect key</button>
</form>
<p>Create a key at <a href="https://data.stalkchain.com/dashboard" target="_blank" rel="noopener">data.stalkchain.com/dashboard</a>. It is stored encrypted and never shown again.</p>`,
    problem ? 400 : 200,
  );
}

export function connectedPage(ticket: Ticket): Response {
  return page(
    'StalkChain connected',
    `<h1>Key connected</h1><p>${isServer(ticket) ? 'Your server' : 'Your account'} is ready. Go back to Discord and try <code>/stalkchain traders</code>. It can take up to a minute to start working.</p>`,
  );
}

export function expiredPage(): Response {
  return page('Link expired', `<h1>This link has expired</h1><p>Connect links work for a few minutes. Run <code>/stalkchain connect</code> in Discord to get a new one.</p>`, 410);
}
