# StalkChain for Linear

A Linear OAuth app, running on a Cloudflare Worker, for research and trading teams that track crypto in Linear.

- **Alerts become issues.** Every StalkChain alert the workspace's key owns that fires (price thresholds, smart-money buys, insider moves, cluster sells, lock endings, liquidity drops) becomes one Linear issue in the chosen team, labelled `StalkChain`. Deduplicated per alert and firing. Optional: also file live feed activity (`stalkchain_fomo_alerts`) filtered by type, chain, trader and minimum USD.
- **Research on mention.** When an issue or comment mentions a Solana token mint or `trader:handle`, the app comments a StalkChain research summary (token quality + tracked traders holding it, or a trader's track record) and, for tokens, attaches a Solscan link card. At most 3 mentions per issue, each researched once.
- **Own key per workspace.** Each Linear workspace pastes its own StalkChain API key on the settings page. It is checked against `GET /api/v1/me`, then stored AES-GCM encrypted in KV. No shared StalkChain key exists.

Read-only: the app can only call `stalkchain_alert_list`, `stalkchain_fomo_alerts`, `stalkchain_token_quality`, `stalkchain_fomo_kol_holders` and `stalkchain_fomo_trader_report` (allowlist in `src/stalkchain.ts`). It never calls trading or `agent_*` tools and never creates or deletes StalkChain alerts.

## How it works

| Route | What it does |
|---|---|
| `GET /` | Landing page with **Add to Linear** |
| `GET /oauth/start` | Redirects to `https://linear.app/oauth/authorize` with `actor=app`, `scope=read,write`, a single-use `state` |
| `GET /oauth/callback` | Exchanges the code at `https://api.linear.app/oauth/token`, stores the workspace (access + refresh token, app user id), sets a signed session cookie, opens settings |
| `GET/POST /settings` | StalkChain key, target team (creates or reuses the `StalkChain` label), feed filters, research on/off. CSRF-protected |
| `POST /settings/disconnect` | Revokes the Linear token and deletes the workspace record |
| `POST /webhooks/linear` | Linear webhooks (Issue, Comment, OAuthApp). Verifies `Linear-Signature` (HMAC-SHA256 of the raw body) and the signed `webhookTimestamp` (within 60 s) with `LinearWebhookClient` from `@linear/sdk/webhooks`, answers 200 at once and does the research in `waitUntil` |
| `POST /alerts/<orgId>` | Optional push endpoint for forwarders (n8n, Zapier, scripts): `Authorization: Bearer <ingest token>` shown on the settings page; body is a StalkChain alert, feed item, list or tool result |
| cron `*/5 * * * *` | For each workspace: refresh the Linear token if it expires within 10 min, call `stalkchain_alert_list` (0 credits) and file alerts fired since the key was connected; if the feed is on, call `stalkchain_fomo_alerts` with `since` = last seen item (`X-Max-Credits: 125`) |

Why polling and not StalkChain webhooks: `stalkchain_alert_create` only delivers to email or a Discord, Slack or Telegram webhook URL, so it cannot post to this worker. Polling `stalkchain_alert_list` is free and catches every alert the user creates anywhere.

Credits (the workspace's own key): alerts to issues 0; live feed 125 per poll when switched on (about 36,000 per day); research per token mention up to 750 (`token_quality` 250 + `fomo_kol_holders` 500), per trader mention up to 1,000. Every call sends `X-Max-Credits` at the listed price so a price change is refused rather than charged.

Linear tokens: access tokens last 24 h and refresh tokens 30 days (rotating). The worker refreshes ahead of expiry and saves the new pair. If Linear rejects a refresh, the workspace is marked `needsReauth` and skipped until an admin reinstalls.

## Develop

```sh
npm ci
npm run build      # tsc --noEmit
npm test           # vitest: 47 tests, mocked fetch, no network, no credits
npm run lint       # eslint
npm run deploy:dry # wrangler deploy --dry-run
cp .dev.vars.example .dev.vars   # fill in, then:
npm run dev        # wrangler dev on http://localhost:8787
```

Tests cover webhook signature checks (valid, missing, wrong secret, tampered body, stale timestamp, bad length), research comments and attachments, credit caps, dedupe (alerts, feed events, deliveries, issue+mention), loop prevention (events by the app user), OAuth start/callback/state reuse, token refresh and reauth, settings CSRF and key validation, the ingest endpoint, encryption at rest, and the real `@linear/sdk` GraphQL calls against a mocked fetch.

## Environment

| Name | Kind | Value |
|---|---|---|
| `PUBLIC_URL` | var (`wrangler.toml`) | Public https URL of the worker, no trailing slash |
| `STALKCHAIN_BASE_URL` | var | `https://data.stalkchain.com` |
| `STORE` | KV binding | Workspace records and dedupe marks |
| `LINEAR_CLIENT_ID` | secret | From the Linear OAuth app |
| `LINEAR_CLIENT_SECRET` | secret | From the Linear OAuth app |
| `LINEAR_WEBHOOK_SECRET` | secret | Webhook signing secret from the Linear OAuth app |
| `ENCRYPTION_KEY` | secret | `openssl rand -base64 32` |
| `SESSION_SECRET` | secret | `openssl rand -hex 32` |

## Deploy

```sh
npx wrangler login
npx wrangler kv namespace create STORE        # paste the id into wrangler.toml
# set PUBLIC_URL in wrangler.toml to the workers.dev URL (or a custom domain)
for s in LINEAR_CLIENT_ID LINEAR_CLIENT_SECRET LINEAR_WEBHOOK_SECRET ENCRYPTION_KEY SESSION_SECRET; do npx wrangler secret put $s; done
npm run deploy
```

Then in the Linear OAuth app set the callback URL to `<PUBLIC_URL>/oauth/callback` and the webhook URL to `<PUBLIC_URL>/webhooks/linear` with resource types **Issues** and **Comments** (Linear then creates the webhook in every workspace that installs the app and sends `OAuthApp revoked` on uninstall).

## Listing

`listing/listing.md` has the Integration Directory copy, `listing/icon-color-320.png` and `listing/icon-white-320.png` the 320 px icons, and `listing/screenshots/` three 1600 x 1000 showcase images rendered from the app's real output (`npm run showcase`). Submission steps are in `NEEDS-ANTOINE.md`.

Support: https://stalkchain.com (support@stalkchain.com) · Privacy: https://data.stalkchain.com/privacy · Terms: https://data.stalkchain.com/terms
