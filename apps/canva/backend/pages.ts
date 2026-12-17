/** The connect page Canva opens in its authorization tab (GET /oauth/authorize). */
const esc = (s: string) =>
  s.replace(/[<>&'"]/g, (c) =>
    c === "<"
      ? "&lt;"
      : c === ">"
        ? "&gt;"
        : c === "&"
          ? "&amp;"
          : c === "'"
            ? "&#39;"
            : "&quot;",
  );

export type AuthorizeParams = {
  client_id: string;
  redirect_uri: string;
  state: string;
  code_challenge: string;
  code_challenge_method: string;
  scope: string;
};

export function connectPage(params: AuthorizeParams, error?: string): string {
  const hidden = Object.entries(params)
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`)
    .join("");
  const cancel = new URL(params.redirect_uri);
  cancel.searchParams.set("error", "access_denied");
  cancel.searchParams.set("state", params.state);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Connect StalkChain to Canva</title>
<style>
  :root { color-scheme: light dark; --accent: #2d5ce8; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; background: #f3f5ff; color: #12142a; }
  main { width: min(440px, 100% - 32px); background: #fff; border-radius: 16px; padding: 32px; box-shadow: 0 8px 32px rgba(26, 21, 96, .12); }
  .logo { width: 48px; height: 48px; border-radius: 12px; background: linear-gradient(135deg, #1a1560, #2d5ce8); color: #fff; font-weight: 800; font-size: 28px; display: grid; place-items: center; }
  h1 { font-size: 22px; margin: 16px 0 8px; }
  p { margin: 0 0 16px; color: #4a4f6a; }
  label { display: block; font-weight: 600; margin-bottom: 6px; }
  input[type=password] { width: 100%; padding: 12px 14px; font: inherit; border: 1px solid #c7cce0; border-radius: 10px; }
  input[type=password]:focus { outline: 2px solid var(--accent); border-color: transparent; }
  button { width: 100%; margin-top: 16px; padding: 12px; font: inherit; font-weight: 600; color: #fff; background: var(--accent); border: 0; border-radius: 10px; cursor: pointer; }
  .error { background: #ffecec; color: #9b1c1c; border-radius: 10px; padding: 10px 12px; margin-bottom: 16px; }
  .links { display: flex; justify-content: space-between; gap: 12px; margin-top: 20px; font-size: 14px; }
  a { color: var(--accent); }
  small { display: block; margin-top: 16px; color: #6b7090; font-size: 13px; }
  @media (prefers-color-scheme: dark) {
    body { background: #0e1022; color: #eef0ff; }
    main { background: #181b33; box-shadow: none; }
    p, small { color: #aab0d0; }
    input[type=password] { background: #0e1022; color: #eef0ff; border-color: #3a3f63; }
    .error { background: #3a1620; color: #ffc9c9; }
    a { color: #8fb0ff; }
  }
</style>
</head>
<body>
<main>
  <div class="logo" aria-hidden="true">S</div>
  <h1>Connect StalkChain</h1>
  <p>Paste your StalkChain API key. Canva cards use your own key, and each card uses data calls from your StalkChain plan.</p>
  ${error ? `<div class="error" role="alert">${esc(error)}</div>` : ""}
  <form method="post" action="/oauth/authorize">
    ${hidden}
    <label for="api_key">API key</label>
    <input id="api_key" name="api_key" type="password" placeholder="sc_..." autocomplete="off" required autofocus>
    <button type="submit">Connect</button>
  </form>
  <div class="links">
    <a href="https://data.stalkchain.com/dashboard" target="_blank" rel="noopener">Get an API key or sign up</a>
    <a href="${esc(cancel.toString())}">Cancel</a>
  </div>
  <small>Your key is encrypted and only used to load the cards you ask for. Disconnect any time from the app, or remove the app in Canva. <a href="https://data.stalkchain.com/privacy" target="_blank" rel="noopener">Privacy</a> · <a href="https://data.stalkchain.com/terms" target="_blank" rel="noopener">Terms</a></small>
</main>
</body>
</html>`;
}

export function errorPage(message: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>StalkChain connection error</title></head><body style="font:16px system-ui;padding:32px"><h1>Can't connect</h1><p>${esc(message)}</p></body></html>`;
}
