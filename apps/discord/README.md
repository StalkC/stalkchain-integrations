# StalkChain for Discord

A Discord app for crypto servers: token, wallet, trader and smart-money lookups as slash commands. It runs on one Cloudflare Worker, like [`apps/slack`](../slack).

| Command | StalkChain tool | Credits |
|---|---|---|
| `/stalkchain token address: [chain:]` | `stalkchain_token_quality` (Solana mint) or `stalkchain_token_info` (0x address; default Ethereum) | 250 |
| `/stalkchain wallet address:` | `stalkchain_wallet_portfolio` | 250 |
| `/stalkchain trader handle:` | `stalkchain_fomo_trader_report` | 1,000 |
| `/stalkchain traders [window:]` | `stalkchain_fomo_leaderboard` (24h, 7d, 30d, all) | 250 |
| `/stalkchain smart-money [window:] [chain:]` | `stalkchain_fomo_multi_trader_entries` (3 or more tracked traders) | 125 |
| `/stalkchain connect for:` | `GET /api/v1/me` to check the key | free |
| `/stalkchain status` | `GET /api/v1/me` | free |
| `/stalkchain disconnect for:`, `/stalkchain help` | none | free |

Lookups answer in the channel; `private:True` shows the answer only to the person who asked. Bad input, a missing key and permission errors are always private.

Read-only: `src/stalkchain.ts` holds an allowlist of the six tools above, and the client refuses anything else. Trading, `agent_*` and alert-writing tools cannot be called.

## Why HTTP interactions and not a gateway bot

- **It fits the repo.** Discord posts each command to a URL, so a Worker is enough. A gateway bot needs a process that is always connected.
- **It asks for less.** The app installs with the `applications.commands` scope only: no bot member, no permissions, no privileged intents, no access to messages. That is easier for server admins to accept and for Discord to verify.
- **It does everything these commands need.** What it gives up is events: Discord sends no HTTP event when a server removes the app, so server keys expire after 90 days without use (see below). Posting alerts to a channel would need a bot user and is not part of this version.

## API keys

Each server or user connects their own StalkChain key. There is no shared key.

- **Entered on a web page, not in Discord.** Discord's Developer Policy (rule 4) forbids apps from soliciting credentials, so there is no key field in Discord. `/stalkchain connect` returns a private link to `/connect`, valid for 10 minutes. The link carries a sealed (AES-256-GCM) ticket naming the server or user. The page shows which Discord user made the link, because someone could send their own link to a stranger to get that person's credits.
- **Whose key is used:** the user's own key first, then the server's. The server's key works only where the app is installed in that server.
- **Who can set the server's key:** people with Manage Server.
- **Storage:** checked with `GET /api/v1/me` (free), then encrypted with AES-256-GCM in KV, bound to its owner id. Only `sc_…last4` is ever shown.
- **Deletion:** `/stalkchain disconnect`, or automatically when a user removes the app from their account (`APPLICATION_DEAUTHORIZED`), or after 90 days without a lookup.
- **KV delay:** a new or deleted key can take up to a minute to apply everywhere.

## How it is built

| Piece | File |
|---|---|
| App settings and commands sent to Discord | `manifest.json`, applied by `scripts/configure-app.mjs` |
| Worker entry and routes | `src/index.ts` |
| Ed25519 signature check (WebCrypto, no dependency) | `src/verify.ts` |
| Commands, permissions, deferred answers | `src/interactions.ts` |
| Input parsing, tool calls, API errors | `src/lookups.ts` |
| Embeds and buttons | `src/messages.ts` |
| Connect page, landing page and setup guide | `src/connect.ts`, `src/pages.ts` |
| Encrypted key storage | `src/keys.ts`, `src/crypto.ts` |
| StalkChain REST client (vendored, like the other apps) | `src/stalkchain.ts` |

Routes: `GET /` landing page, `GET /setup` setup guide, `GET /install` redirect to Discord's install page, `GET|POST /connect` key page, `GET /health`, `POST /interactions` commands, `POST /events` webhook events. Both `POST` endpoints from Discord answer 401 unless `X-Signature-Ed25519` matches.

## Environment

| Name | Kind | What |
|---|---|---|
| `DISCORD_APPLICATION_ID` | var | Developer Portal > General Information. Public. |
| `DISCORD_PUBLIC_KEY` | var | Developer Portal > General Information. Public. |
| `SETTINGS_ENCRYPTION_KEY` | secret | `openssl rand -base64 32`. Changing it makes stored keys unreadable, so everyone has to reconnect. |
| `STALKCHAIN_KEYS` | KV binding | `npx wrangler kv namespace create STALKCHAIN_KEYS` |
| `STALKCHAIN_BASE_URL` | var | `https://data.stalkchain.com` |
| `DISCORD_BOT_TOKEN` | your shell only | Used by `npm run configure`. Never deployed. |

## Develop and verify

```sh
npm ci
npm run build        # tsc + wrangler deploy --dry-run (bundles the Worker)
npm test             # unit tests, then the end-to-end run below
npm run e2e          # real Worker in workerd, real Ed25519 signatures, local stand-ins for Discord and StalkChain
npm run lint         # tsc + manifest.json and listing copy against Discord's limits
npm run smoke        # live, free: checks every tool this app calls exists in the StalkChain catalog
npm run screenshots  # re-renders listing/screenshots/*.png from src/messages.ts with headless Chrome
```

Tests never spend credits or reach the network.

## Deploy and list

[NEEDS-ANTOINE.md](NEEDS-ANTOINE.md) has the owner steps in order. [listing/listing.md](listing/listing.md) has the App Directory copy, links and images.
