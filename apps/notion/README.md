# StalkChain for Notion

A public Notion integration (OAuth, `@notionhq/client`) backed by a Cloudflare Worker. It fills a Notion watchlist with live StalkChain data and writes trader reports. Each workspace uses its own StalkChain API key.

## What it does

1. **Install:** the user adds StalkChain from the Notion Marketplace, or from `/oauth/start`, and picks the pages to share. Notion redirects to `/oauth/callback`. The worker exchanges the code and stores the access and refresh tokens, encrypted, under `ws:<workspace_id>` in KV. It then opens a one-hour session cookie and redirects to `/settings`.
2. **Settings** (`/settings`, signed in through Notion OAuth):
   - The user pastes a StalkChain API key. It is checked against the free `GET /api/v1/me`, then stored AES-256-GCM encrypted with the `ENCRYPTION_KEY` secret. The page only ever shows its last 4 characters.
   - The user picks a shared page. The worker creates two databases there:
     - **StalkChain watchlist**, with one example row (BONK).
     - **StalkChain trader reports**.
   - The user picks a refresh schedule (on demand, 1 h, 6 h or 24 h), or clicks **Refresh all rows now**.
   - **Trader report** form, and **Disconnect**, which revokes the Notion token and deletes the KV record.
3. **Watchlist rows** take an `Address`, which is a Solana mint, a 0x token or a wallet. They also have `Type` (Token or Wallet) and `Chain` (needed for 0x tokens; the default is base).
   - Token rows call `stalkchain_token_due_diligence_brief {token, chain?}` (1,000 credits). That one call covers on-chain safety, holder quality and tracked-trader holders. It fills these columns:
     - Price, Market cap, Holders
     - Tracked trader holders, Top 10 share
     - Organic score, Risk score
     - Flags, Brief, Status, Last refreshed
   - Wallet rows call `stalkchain_wallet_portfolio {wallet, minValueUsd: 1}` (250 credits). They fill Portfolio value and Top holdings.
   - Every call sends `X-Max-Credits` set to the tool's list price, so a call can never cost more than that.
4. **On demand:**
   - Tick **Refresh** on a watchlist row, or **Generate** on a trader-reports row. The 15-minute cron picks it up and unticks it.
   - The settings page also runs both immediately.
5. **Trader reports** call `stalkchain_fomo_trader_report {trader}` (1,000 credits). Each one appends to the row's page:
   - a summary
   - key numbers
   - the full JSON
   
   It also sets PnL (USD), Win rate and Generated.
6. **Cron** (`*/15 * * * *`), for every workspace with a key:
   - generates the requested reports (at most 10 per run)
   - then runs either the full refresh, if it is due, or the ticked rows only
   - At most 50 rows are refreshed per run.
   - The run stops early on `unauthorized`, `out_of_credits` or `SPEND_CAP_EXCEEDED`, so a broken key can't spend calls row after row.
   - One workspace failing never blocks the others.

StalkChain is read-only research. The client refuses `stalkchain_agent_*` (trading) tools.

### Notion API details
- The worker uses `Notion-Version: 2025-09-03`, the `@notionhq/client` 5.35 default and the data-sources model:
  - `databases.create({ initial_data_source: { properties } })`
  - `dataSources.query`
  - `pages.create({ parent: { type: 'data_source_id' } })`
- Moving to `2026-12-01` means passing `filter_properties` to `dataSources.query`, because that version returns only the title property by default.
- Installs that come from the Marketplace may carry no `state`, and they are accepted. Installs started at `/oauth/start` must carry the one-time state the worker issued.
- If the listing has a template (**Notion URL for optional template**), Notion returns `duplicated_template_id` and the worker builds both databases in that page automatically.
- On a Notion `401`, the worker refreshes the access token once with the stored refresh token and retries.

### Response fields
`openapi.json` types tool results only as `ToolResult.data` (free-form JSON). `src/extract.ts` reads values by field name, breadth-first (for example `priceUsd`, `marketCapUsd`, `holderCount`, `trackedHolders`, `top10HoldersPercent`, `organicScore`, `riskScore`, `flags`, `markdown`). It also accepts common alternative names. Check one real response before launch (see NEEDS-ANTOINE.md, step 9).

## Layout

```
src/index.ts       router (landing, OAuth, settings, forms) + cron handler
src/notion.ts      Notion client, token refresh, database schemas, block helpers
src/watchlist.ts   row refresh (token brief / wallet portfolio → properties)
src/reports.ts     trader report pages
src/stalkchain.ts  trimmed copy of packages/cli/src/sdk.ts
src/extract.ts     reads fields out of tool results
src/crypto.ts      AES-GCM, random tokens, constant-time compare
src/store.ts       KV records (installations, sessions, OAuth state)
src/html.ts        landing and settings pages
listing/           Marketplace copy, icons, screenshots
scripts/           listing screenshot renderer (headless Chrome)
```

## Develop

```bash
npm ci
npm run build      # tsc --noEmit
npm test           # vitest: unit + handler tests, fetch mocked (no network, no credits)
npm run lint
npm run deploy:dry # wrangler deploy --dry-run
cp .dev.vars.example .dev.vars && npx wrangler dev   # local; needs a Notion dev integration
npm run listing:screens   # regenerate listing/screenshots and icons
```

## Environment

| Name | Kind | Value |
|---|---|---|
| `INSTALLS` | KV binding | `npx wrangler kv namespace create INSTALLS` → put the id in `wrangler.toml` |
| `PUBLIC_URL` | var | `https://notion.stalkchain.com` (redirect URI = `PUBLIC_URL/oauth/callback`) |
| `STALKCHAIN_BASE_URL` | var | `https://data.stalkchain.com` |
| `NOTION_CLIENT_ID` | secret | OAuth client ID from the Notion developer portal |
| `NOTION_CLIENT_SECRET` | secret | OAuth client secret |
| `ENCRYPTION_KEY` | secret | `openssl rand -base64 32`. Rotating it makes every stored token and key unreadable, so users would need to reconnect. |

## Deploy

```bash
npx wrangler login
npx wrangler kv namespace create INSTALLS     # paste id into wrangler.toml
npx wrangler secret put NOTION_CLIENT_ID
npx wrangler secret put NOTION_CLIENT_SECRET
openssl rand -base64 32 | npx wrangler secret put ENCRYPTION_KEY
npx wrangler deploy
```

Then attach the custom domain `notion.stalkchain.com` to the worker. If you use the `*.workers.dev` URL instead, set `PUBLIC_URL` to it and register that redirect URI in Notion.

## Submit
The steps that need Antoine's accounts are in [NEEDS-ANTOINE.md](NEEDS-ANTOINE.md). The listing copy is in [listing/listing.md](listing/listing.md).
