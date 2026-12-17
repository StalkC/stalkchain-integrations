import type { OrgRecord } from './store';

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const CSS = `
:root{color-scheme:dark;--bg:#0b0d10;--card:#14171c;--line:#262b33;--text:#e7e9ee;--muted:#9aa3b2;--accent:#3b6ef5}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Inter","Segoe UI",sans-serif;background:var(--bg);color:var(--text)}
main{max-width:720px;margin:0 auto;padding:48px 20px}
h1{font-size:28px;margin:0 0 8px}h2{font-size:17px;margin:28px 0 10px}.card h2{margin-top:0}p{color:var(--muted)}
.brand{display:flex;align-items:center;gap:12px;margin-bottom:24px}.brand img{width:40px;height:40px;border-radius:10px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px;margin:16px 0}
label{display:block;font-weight:600;margin:14px 0 6px}small{color:var(--muted);display:block;margin-top:4px}
input[type=text],input[type=password],input[type=number],select{width:100%;padding:10px 12px;border-radius:8px;border:1px solid var(--line);background:#0f1216;color:var(--text);font:inherit}
.row{display:flex;gap:12px}.row>div{flex:1}.check{display:flex;gap:8px;align-items:center;font-weight:500}
button,.btn{display:inline-block;background:var(--accent);color:#fff;border:0;border-radius:8px;padding:11px 18px;font-weight:700;font:inherit;font-weight:700;cursor:pointer;text-decoration:none}
.btn.secondary,button.secondary{background:transparent;color:var(--muted);border:1px solid var(--line)}
code{background:#0f1216;border:1px solid var(--line);border-radius:6px;padding:2px 6px;font-size:13px;word-break:break-all}
.ok{color:var(--accent)}.warn{color:#f59e0b}ul{color:var(--muted);padding-left:20px}footer{margin-top:40px;color:var(--muted);font-size:13px}footer a{color:var(--muted)}
`;

export function page(title: string, body: string): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>${CSS}</style></head><body><main>
<div class="brand"><img src="/icon.png" alt=""><strong>StalkChain for Linear</strong></div>
${body}
<footer>Read-only research. Uses your own StalkChain API key. <a href="https://stalkchain.com">Support</a> · <a href="https://data.stalkchain.com/privacy">Privacy</a> · <a href="https://data.stalkchain.com/terms">Terms</a></footer>
</main></body></html>`;
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export function homePage(): Response {
  return page(
    'StalkChain for Linear',
    `<h1>StalkChain alerts and research, in Linear</h1>
<p>For research and trading teams that track Solana tokens and traders in Linear.</p>
<div class="card"><ul>
<li>Your fired StalkChain alerts become Linear issues in the team you choose, labelled <strong>StalkChain</strong>, never duplicated.</li>
<li>Mention a Solana token mint or <code>trader:handle</code> in an issue or comment and StalkChain adds a research comment and attachment.</li>
<li>Each workspace connects its own StalkChain API key. Nothing is shared.</li>
</ul></div>
<p><a class="btn" href="/oauth/start">Add to Linear</a></p>`,
  );
}

export function messagePage(title: string, message: string, status = 200): Response {
  const res = page(title, `<h1>${esc(title)}</h1><p>${esc(message)}</p><p><a class="btn secondary" href="/">Back</a></p>`);
  return new Response(res.body, { status, headers: res.headers });
}

export interface SettingsView {
  org: OrgRecord;
  teams: { id: string; name: string; key: string }[];
  csrf: string;
  ingestUrl: string;
  notice?: string;
  error?: string;
}

export function settingsPage(v: SettingsView): Response {
  const { org } = v;
  const teamOptions = v.teams
    .map((t) => `<option value="${esc(t.id)}"${t.id === org.teamId ? ' selected' : ''}>${esc(t.name)} (${esc(t.key)})</option>`)
    .join('');
  const types = ['', 'buy', 'sell', 'thesis', 'whale', 'milestone', 'listing', 'perp', 'transfer']
    .map((t) => `<option value="${t}"${(org.feed.type ?? '') === t ? ' selected' : ''}>${t || 'All types'}</option>`)
    .join('');
  const chains = ['', 'solana', 'robinhood', 'base', 'bsc', 'eth', 'monad', 'hyperliquid']
    .map((c) => `<option value="${c}"${(org.feed.chain ?? '') === c ? ' selected' : ''}>${c || 'All chains'}</option>`)
    .join('');
  return page(
    'StalkChain for Linear: settings',
    `<h1>${esc(org.orgName)}</h1>
${v.notice ? `<p class="ok">${esc(v.notice)}</p>` : ''}${v.error ? `<p class="warn">${esc(v.error)}</p>` : ''}
<form method="post" action="/settings">
<input type="hidden" name="csrf" value="${esc(v.csrf)}">
<div class="card">
<h2>StalkChain API key</h2>
<label for="key">API key</label>
<input id="key" name="apiKey" type="password" autocomplete="off" placeholder="${org.keyHint ? `Saved (ends in ${esc(org.keyHint)}). Paste a new key to replace it.` : 'sc_...'}">
<small>Create one at <a href="https://data.stalkchain.com/dashboard" style="color:inherit">data.stalkchain.com/dashboard</a>. Stored encrypted for this workspace only. Research uses this key's credits.</small>
</div>
<div class="card">
<h2>Alerts to issues</h2>
<label for="team">Create issues in team</label>
<select id="team" name="teamId" required><option value="">Choose a team</option>${teamOptions}</select>
<small>Every alert you set in StalkChain that fires becomes one issue here, labelled StalkChain. Checked every 5 minutes, free.</small>
<label class="check"><input type="checkbox" name="feedEnabled"${org.feed.enabled ? ' checked' : ''}> Also file live feed activity (125 credits per 5-minute poll)</label>
<div class="row"><div><label for="ftype">Type</label><select id="ftype" name="feedType">${types}</select></div>
<div><label for="fchain">Chain</label><select id="fchain" name="feedChain">${chains}</select></div></div>
<div class="row"><div><label for="ftrader">Trader (handle)</label><input id="ftrader" name="feedTrader" type="text" value="${esc(org.feed.trader ?? '')}"></div>
<div><label for="fmin">Min USD</label><input id="fmin" name="feedMinUsd" type="number" min="0" step="1" value="${org.feed.minUsd ?? ''}"></div></div>
</div>
<div class="card">
<h2>Research on mentions</h2>
<label class="check"><input type="checkbox" name="enrich"${org.enrich ? ' checked' : ''}> Add StalkChain research when an issue or comment mentions a Solana mint or <code>trader:handle</code></label>
<small>Up to 3 mentions per issue, each researched once. A token costs up to 750 credits, a trader up to 1,000.</small>
</div>
<p><button type="submit">Save settings</button></p>
</form>
<div class="card">
<h2>Push alerts from elsewhere (optional)</h2>
<p>Send StalkChain alert or feed JSON from n8n, Zapier or a script:</p>
<p><code>POST ${esc(v.ingestUrl)}</code><br><code>Authorization: Bearer ${esc(org.ingestToken)}</code></p>
</div>
<form method="post" action="/settings/disconnect"><input type="hidden" name="csrf" value="${esc(v.csrf)}"><button class="secondary" type="submit">Disconnect this workspace</button></form>`,
  );
}
