# StalkChain for Asana

An Asana app built on [App Components](https://developers.asana.com/docs/app-components), with a Cloudflare Worker as its app server.

## What it does

| Component | What the user sees | Endpoint |
|---|---|---|
| Entry point + lookup | "Add StalkChain research" on a task. Paste a Solana mint, `chain:0x…` address or `@handle`; the typeahead offers the chain for bare `0x` addresses | `GET /lookup/typeahead`, `POST /lookup/attach` |
| Modal form | Same, as a form with a typeahead field | `GET /form/metadata`, `POST /form/submit` |
| Widget | Live card on the task. Tokens: price and 24h change, market cap, holders, tracked traders holding (count and USD), safety. Traders: realized PnL, win rate, wallets | `GET /widget` |
| Rule action "Add StalkChain research to task" | Finds the token or @handle in the task (or uses a fixed one), posts a research comment, and can attach the live widget | `GET /rule/research/metadata`, `POST /rule/research/submit`, `POST /rule/research/run` |
| Rule action "Create tasks from StalkChain alerts" | One subtask per new alert from the StalkChain live feed, filtered by trader, token, type and minimum USD; alerts are never repeated | `GET /rule/alerts/metadata`, `POST /rule/alerts/submit`, `POST /rule/alerts/run` |
| Auth | Asana OAuth, then the user pastes **their own** StalkChain API key | `GET /auth`, `GET /oauth/callback`, `POST /connect` |

Attached resources are URLs on this worker (`/r/token/<chain>/<address>`, `/r/trader/<handle>`) so the widget's `match_resource_url_pattern` only matches our own links. Opening one redirects to stalkchain.com (Solana tokens), DEX Screener search (EVM tokens) or fomo.family (traders).

StalkChain tools used (read-only): `stalkchain_token_onchain` (Solana), `stalkchain_token_info` (EVM), `stalkchain_fomo_kol_holders`, `stalkchain_fomo_trader_report`, `stalkchain_fomo_alerts`, plus the free `GET /api/v1/me` to check a key. No trading or `agent_*` tools.

Credits: a token widget makes 2 calls (onchain/info + kol_holders), a trader widget 1. Results are cached 5 minutes per resource, so reopening tasks does not charge again.

## Security

- Every app component request is checked before anything else (`src/signature.ts`): HMAC-SHA256 of the raw query string (GET) or the body's `data` string (POST), keyed with the OAuth client secret, compared in constant time with `x-asana-request-signature`; expired `expires_at` is rejected. Failures return 400.
- OAuth `state` is a random UUID stored for 10 minutes and single-use; mismatch returns 422. Deny posts an error to `https://app.asana.com` and closes the popup.
- StalkChain keys and Asana tokens are AES-GCM encrypted in KV (`ENCRYPTION_KEY`). Keys are per Asana user. A user can opt in to share their key with their workspace (teammates' widget views then use that key).
- CORS allows only `https://app.asana.com`. Rule action runs are idempotent on `idempotency_key`.

## Setup and deploy

Requires Node 22.

```bash
cd apps/asana
npm ci
npm test            # 48 tests, all network mocked
npm run lint        # tsc + eslint
npm run build       # wrangler deploy --dry-run

npx wrangler login
npx wrangler kv namespace create STORE      # paste the id into wrangler.toml
npx wrangler secret put ASANA_CLIENT_ID
npx wrangler secret put ASANA_CLIENT_SECRET
openssl rand -base64 32 | npx wrangler secret put ENCRYPTION_KEY
npx wrangler deploy
```

Set `APP_ORIGIN` in `wrangler.toml` to the URL wrangler prints (or a custom domain) before the final deploy, then enter the URLs from `listing/app-components.json` in the Asana developer console.

### Environment

| Name | Kind | Purpose |
|---|---|---|
| `APP_ORIGIN` | var | Public origin of the worker; used for redirect URI, callbacks and resource URLs |
| `STALKCHAIN_BASE_URL` | var | Defaults to `https://data.stalkchain.com` |
| `STORE` | KV binding | Encrypted keys/tokens, OAuth state, rule configs, idempotency, 5-minute cache |
| `ASANA_CLIENT_ID` | secret | Developer console > OAuth |
| `ASANA_CLIENT_SECRET` | secret | Developer console > OAuth; also verifies request signatures |
| `ENCRYPTION_KEY` | secret | 32 random bytes, base64 |

Local dev: put the three secrets in `.dev.vars` (git-ignored) and run `npm run dev`. Asana needs HTTPS, so test against a deployed worker or a tunnel.

## Listing

`listing/` holds the directory copy (`listing.md`), developer-console values (`app-components.json`), icons and screenshots. Screenshots are rendered headless from the app's own response builders: `CHROME_BIN=/path/to/chrome npm run screenshots`.

## Submission

See `NEEDS-ANTOINE.md` for the exact console, deploy and review steps.
