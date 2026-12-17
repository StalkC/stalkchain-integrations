# StalkChain for Slack

A distributable Slack app (OAuth v2, any number of workspaces) that runs on one Cloudflare Worker.

- `/stalkchain token <mint>`: quality card for a Solana token (`stalkchain_token_quality`, 250 credits). For a 0x address: `/stalkchain token <0x address> [chain]` (`stalkchain_token_info`, 250 credits; chain is ethereum, base, bsc, robinhood, monad or hyperliquid, default ethereum).
- `/stalkchain trader <handle>`: a tracked trader's track record (`stalkchain_fomo_trader_report`, 1,000 credits).
- `/stalkchain wallet <address>`: what a Solana or EVM wallet holds (`stalkchain_wallet_portfolio`, 250 credits).
- Link cards: `stalkchain.com/token/…`, `solscan.io/token/…` and `dexscreener.com/<chain>/…` links get a token card (same tools as above). DexScreener links that carry a pool address, not a token address, get no card.
- App Home: admins (or the installer) connect the workspace's own StalkChain API key, pick an alerts channel, and turn link cards and the live trader feed on or off. The key is checked with `GET /api/v1/me` (free), then stored AES-256-GCM encrypted in KV, bound to the team id. It is never shown again; Home shows only `sc_…last4`.
- Alerts: a cron every 5 minutes calls `stalkchain_alert_list` (free) for each connected workspace and posts each newly fired alert to its alerts channel once. Alerts that fired before the channel was set are recorded, not posted. Optional live trader feed: `stalkchain_fomo_alerts` (125 credits per check) with a minimum trade size, deduped by `eventId`.
- Uninstall (`app_uninstalled`) deletes the workspace's tokens and stored key; `tokens_revoked` deletes the bot token.

Read-only research: the app never calls trading or `agent_*` tools. Every StalkChain call uses the workspace's own key; there is no shared StalkChain key.

## How it is built

| Piece | File |
|---|---|
| Slack app manifest (scopes, command, events, unfurl domains, Marketplace fields) | `manifest.yaml` |
| Worker entry: landing page, `/health`, Slack routes, cron | `src/index.ts` |
| Slack handlers on [slack-cloudflare-workers](https://github.com/slack-edge/slack-cloudflare-workers) (`SlackOAuthApp`, KV installation and state stores) | `src/app.ts` |
| Alert poller | `src/alerts.ts` |
| Block Kit cards, App Home, settings modal | `src/blocks.ts` |
| StalkChain REST client (vendored from `packages/cli/src/sdk.ts`) | `src/stalkchain.ts` |
| Key encryption (AES-256-GCM, team id as additional data) | `src/crypto.ts` |

Routes: `GET /` landing page with "Add to Slack", `GET /slack/install` starts OAuth, `GET /slack/oauth_redirect` finishes it, `POST /slack/events` takes events, slash commands and interactivity. Every `POST /slack/events` request is rejected with 401 unless its `X-Slack-Signature` matches the signing secret and its timestamp is under 5 minutes old (tested in `test/signature.test.ts`).

## Environment

| Name | Kind | What |
|---|---|---|
| `SLACK_CLIENT_ID` | secret | Slack app Basic Information |
| `SLACK_CLIENT_SECRET` | secret | Slack app Basic Information |
| `SLACK_SIGNING_SECRET` | secret | Slack app Basic Information |
| `SETTINGS_ENCRYPTION_KEY` | secret | `openssl rand -base64 32`. Changing it makes stored keys unreadable (workspaces reconnect). |
| `SLACK_BOT_SCOPES` | var (wrangler.toml) | Must match `manifest.yaml`; `npm run lint` checks it |
| `STALKCHAIN_BASE_URL` | var | `https://data.stalkchain.com` |
| `SLACK_INSTALLATIONS`, `SLACK_OAUTH_STATES`, `TEAM_SETTINGS` | KV bindings | Create with `npx wrangler kv namespace create <NAME>` |

For local runs, copy `.dev.vars.example` to `.dev.vars` (gitignored).

## Develop and verify

```sh
npm ci
npm run build        # tsc + wrangler deploy --dry-run (bundles the Worker)
npm test             # 79 tests: signatures, handlers with mocked fetch, alerts, crypto, parsing, Block Kit limits
npm run lint         # tsc + manifest.yaml against Slack's manifest JSON schema + scopes/URL consistency
npm run smoke        # live, free: checks every tool this app calls exists in the StalkChain catalog
npm run screenshots  # re-renders listing/screenshots/*.png from src/blocks.ts with headless Chrome
```

Tests never spend credits: all StalkChain and Slack calls are mocked. `npm run smoke` only calls the free catalog endpoint.

## Deploy

```sh
npx wrangler login
npx wrangler kv namespace create SLACK_INSTALLATIONS   # paste each id into wrangler.toml
npx wrangler kv namespace create SLACK_OAUTH_STATES
npx wrangler kv namespace create TEAM_SETTINGS
npx wrangler secret put SLACK_CLIENT_ID
npx wrangler secret put SLACK_CLIENT_SECRET
npx wrangler secret put SLACK_SIGNING_SECRET
openssl rand -base64 32 | npx wrangler secret put SETTINGS_ENCRYPTION_KEY
npm run deploy
```

Then attach the custom domain `slack.stalkchain.com` to the Worker (or replace that host in `manifest.yaml` with the `*.workers.dev` URL; `npm run lint` checks all URLs share one host). The full owner checklist, including Slack app creation and the Marketplace submission, is in [NEEDS-ANTOINE.md](NEEDS-ANTOINE.md).

## Slack Marketplace

Listing copy, scope justifications, reviewer test steps and the security answers are in [listing/listing.md](listing/listing.md); the icon is `listing/icon-512.png` and the screenshots are `listing/screenshots/*.png` (1600×1000, rendered from the app's real Block Kit output with example data). Slack only accepts a Marketplace submission once the app is installed in at least 10 active workspaces.
