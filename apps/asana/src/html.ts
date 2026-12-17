import { ASANA_ORIGIN } from './env';

// Pages shown in the Asana authentication popup.

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

const STYLE = `
  :root { color-scheme: dark; }
  body { margin: 0; font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b0d12; color: #e8eaf0; }
  main { max-width: 440px; margin: 48px auto; padding: 0 24px; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  p { color: #a8aec0; margin: 0 0 16px; }
  label { display: block; font-weight: 600; margin: 16px 0 6px; }
  input[type=password] { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 8px; border: 1px solid #2c3242; background: #131722; color: #e8eaf0; font: inherit; }
  .check { display: flex; gap: 8px; align-items: flex-start; font-weight: 400; color: #c6cbd8; }
  button { margin-top: 20px; width: 100%; padding: 11px; border: 0; border-radius: 8px; background: #22c55e; color: #05150b; font-weight: 700; font-size: 15px; cursor: pointer; }
  .err { background: #3a1418; border: 1px solid #7f1d1d; color: #fecaca; padding: 10px 12px; border-radius: 8px; margin: 12px 0; }
  a { color: #4ade80; }
  .brand { display: flex; align-items: center; gap: 10px; margin-bottom: 20px; font-weight: 700; }
  .brand img { width: 28px; height: 28px; border-radius: 6px; }
  small { color: #7d8496; }`;

function page(title: string, body: string, script = ''): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title><style>${STYLE}</style></head><body><main>
<div class="brand"><img src="https://stalkchain.com/favicon-32x32.png" alt="">StalkChain for Asana</div>
${body}</main>${script ? `<script>${script}</script>` : ''}</body></html>`;
}

export function connectKeyPage(opts: { session: string; name?: string; workspace?: string; error?: string }): string {
  const hello = opts.name ? `Signed in to Asana as ${escapeHtml(opts.name)}.` : 'Signed in to Asana.';
  const share = opts.workspace
    ? `<label class="check"><input type="checkbox" name="share" value="1"> Let teammates in this workspace use my key for widgets (their views spend my credits)</label>`
    : '';
  return page(
    'Connect StalkChain',
    `<h1>Connect your StalkChain API key</h1>
<p>${hello} Paste your key from <a href="https://data.stalkchain.com/dashboard" target="_blank" rel="noopener">data.stalkchain.com/dashboard</a>. Widgets and rule actions call StalkChain with it; each lookup uses calls from your plan.</p>
${opts.error ? `<div class="err" role="alert">${escapeHtml(opts.error)}</div>` : ''}
<form method="post" action="/connect">
<input type="hidden" name="session" value="${escapeHtml(opts.session)}">
<label for="key">StalkChain API key</label>
<input id="key" type="password" name="api_key" placeholder="sc_..." autocomplete="off" required>
${share}
<button type="submit">Connect</button>
</form>
<p><small>Your key is encrypted at rest and only used for your StalkChain requests. <a href="https://data.stalkchain.com/privacy" target="_blank" rel="noopener">Privacy</a></small></p>`,
  );
}

/** Tells Asana the install finished (https://developers.asana.com/docs/building-app-components). */
export function successPage(): string {
  return page(
    'Connected',
    `<h1>StalkChain is connected</h1><p>You can close this window and go back to Asana.</p>`,
    `window.opener && window.opener.postMessage("success", ${JSON.stringify(ASANA_ORIGIN)}); window.close();`,
  );
}

/** Deny case from the security checklist: post an error to Asana and close. */
export function deniedPage(): string {
  return page(
    'Authorization denied',
    `<h1>Authorization denied</h1><p>StalkChain was not connected. You can close this window.</p>`,
    `window.opener && window.opener.postMessage("error", ${JSON.stringify(ASANA_ORIGIN)}); window.close();`,
  );
}

export function errorPage(message: string): string {
  return page('StalkChain', `<h1>Something needs attention</h1><div class="err" role="alert">${escapeHtml(message)}</div>`);
}

export function landingPage(): string {
  return page(
    'StalkChain for Asana',
    `<h1>StalkChain for Asana</h1><p>Attach a token or a tracked trader to an Asana task and see live price, holders, safety and smart-money data, or let a rule post StalkChain research on tasks.</p>
<p><a href="https://stalkchain.com">stalkchain.com</a> · <a href="https://data.stalkchain.com/privacy">Privacy</a> · <a href="https://data.stalkchain.com/terms">Terms</a> · <a href="mailto:support@stalkchain.com">support@stalkchain.com</a></p>`,
  );
}
