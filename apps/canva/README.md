# StalkChain token cards (Canva app)

A Canva app that inserts a **live stat card** into a design. The user enters a Solana token mint or a trader handle and gets:

- **Token card**: name, symbol, price, 24h change, on-chain holders, tracked traders (KOLs) holding it and their value.
- **Trader card**: handle, all-time profit, win rate (with sample size), trades, followers, portfolio value.

The card can be added **as an image** (SVG uploaded with `@canva/asset`) or **as editable text** (a group of Canva text elements on shape panels, `@canva/design`). Both are drawn from the same layout model, so they match.

Built from Canva's official starter kit (`canva-sdks/canva-apps-sdk-starter-kit`, `templates/hello_world`): design editor intent, App UI Kit, react-intl localization, Canva's ESLint plugin.

## How it gets data (auth)

StalkChain only has API keys (`sc_...`). Canva requires sign-in to happen in its authorization tab, not inside the app iframe, and warns against keeping credentials in web storage. So the app uses Canva's built-in **OAuth** (`auth.initOauth()`), with a small **Cloudflare Worker** (`backend/`) acting as the authorization server:

1. The user clicks **Connect StalkChain**. Canva opens `GET /oauth/authorize` in a tab.
2. The user pastes their own API key. The Worker checks it with `GET /api/v1/me` (free), encrypts it (AES-GCM) and stores it in KV, then redirects back to Canva with a one-time code (PKCE S256 required).
3. Canva calls `POST /oauth/token` (client id/secret) and keeps the access + refresh tokens. The key itself never reaches Canva or the browser.
4. The app calls `POST /api/card` with `Authorization: Bearer <access token>`. The Worker looks up the key and calls StalkChain:
   - token: `stalkchain_token_onchain {token}` (250 credits) + `stalkchain_fomo_kol_holders {address, limit: 5}` (500)
   - trader: `stalkchain_fomo_trader_report {trader}` (1,000)
   Every call sends `X-Max-Credits` at its listed price. Read-only: no trading or agent tools.
5. **Disconnect** in the app, or **Remove from your apps** in Canva, calls `POST /oauth/revoke`, which deletes the stored key.

CORS on `/api/card` only allows the app's origin `https://app-<appid>.canva-apps.com`.

## Layout

```
src/intents/design_editor/app.tsx   the panel UI (connect, token/trader, preview, add)
src/card/                           card types, number formatting, layout -> SVG / editable elements
src/api.ts                          calls the Worker
backend/worker.ts                   routes
backend/oauth.ts                    authorize page + submit, token, revoke
backend/cards.ts                    StalkChain tools -> card JSON
backend/stalkchain.ts               trimmed copy of packages/cli/src/sdk.ts
wrangler.toml                       Worker config (no account_id; placeholders for ids)
listing/                            listing copy + icon, featured image, screenshots
```

## Commands

```bash
npm ci
npm run build      # canva apps build -> dist/app.js + dist/messages_en.json (CANVA_BACKEND_HOST must be the Worker URL)
npm test           # jest: app (jsdom, Canva SDK test envs) + backend (node); StalkChain is mocked, no credits spent
npm run lint       # eslint (Canva plugin) + tsc
npm start          # dev server on :8080 for Developer Portal preview
npm run dev:backend      # wrangler dev (put local secrets in .dev.vars)
npm run deploy:backend   # wrangler deploy
listing/render-assets.sh # re-render listing images with headless Chrome
```

## Environment

Frontend build (`.env`, created from `.env.template`): `CANVA_BACKEND_HOST` (Worker URL), `CANVA_APP_ID`, `CANVA_APP_ORIGIN`.

Worker (`wrangler.toml` vars): `ALLOWED_REDIRECT_URIS`, `CANVA_APP_ORIGIN`, `OAUTH_CLIENT_ID`, KV binding `TOKENS`. Secrets: `OAUTH_CLIENT_SECRET`, `TOKEN_ENCRYPTION_KEY` (`openssl rand -base64 32`). Optional `STALKCHAIN_BASE_URL`.

## Deploy and submit

Step by step in [NEEDS-ANTOINE.md](./NEEDS-ANTOINE.md).
