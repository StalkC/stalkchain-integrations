# StalkChain token card (EmDash plugin)

A sandboxed plugin for [EmDash CMS](https://emdashcms.com) that puts live StalkChain cards in posts:

- **Token card** (Solana mint): price, 24h change, market cap, total holders, a safety read (mint/freeze authority, LP burned, snipers/insiders, rug flag, risk score) and the number and value of tracked traders holding it.
- **Trader card** (StalkChain-tracked handle): all-time PnL, win rate over closed positions, portfolio value, followers, top holdings.

Data is fetched server-side with the **site owner's own StalkChain API key**, cached, and served with a graceful fallback. The plugin declares one capability: `network:request` to `data.stalkchain.com`.

## How it works

```
editor: Admin → StalkChain cards → add mint/handle → preview → shortcode [stalkchain token="<mint>"]
reader: post page → theme snippet → GET /_emdash/api/plugins/stalkchain-token-card/card?kind=token&id=<mint>
plugin: registered? → KV cache fresh? → else POST data.stalkchain.com/api/v1/tools/... (Bearer site key) → escaped HTML + JSON
```

| Piece | File | Notes |
|---|---|---|
| Plugin entry (`SandboxedPlugin`) | `src/plugin.ts` | Public `card` route (GET, `Cache-Control: public, max-age=60, stale-while-revalidate=600`) and private `admin` route (`content:edit_any`). |
| Admin (Block Kit) | `src/admin.ts` | "StalkChain cards" page: add + preview, table with Preview / Refresh / Remove, shortcode to paste. Dashboard widget. |
| Cache + fallback | `src/service.ts` | KV cache (`cacheMinutes` setting, default 10). One refresher per card via a KV lock; others get the stale copy. On API failure the last good card is served marked "(cached)"; with no cache a small "unavailable" card. |
| StalkChain calls | `src/cards.ts`, `src/stalkchain.ts` | Token: `stalkchain_token_onchain` (250 credits) + `stalkchain_fomo_kol_holders` with `includeStats:false` (250). Trader: `stalkchain_fomo_trader_report` (~1,000). Every call sends `X-Max-Credits`. Only `stalkchain_*` read tools; no trading/agent tools. |
| Card HTML | `src/render.ts` | Self-contained, scoped styles, every upstream value escaped, `https:` images only. |
| Theme snippets | `snippets/stalkchain-cards.js`, `snippets/StalkChainCard.astro` | Replace shortcodes client-side, or render server-side in Astro. |
| Registry metadata | `emdash-plugin.jsonc`, `listing/` | Name, keywords, description/installation/FAQ/security sections, icon, screenshots. |

**Abuse guard:** the public route only serves cards an editor added on the admin page (`cards` storage collection, max 200). Visitors cannot make the owner's key pay for arbitrary lookups.

**Why a shortcode and not a Portable Text block?** In EmDash, custom Portable Text blocks and Astro render components are native (trusted) plugin features only; registry plugins run sandboxed and cannot ship them (`emdash-plugin build` drops `portableTextBlocks`). The shortcode plus a one-time theme snippet is the registry-installable path.

## Setup (site owner)

1. Install the plugin from the EmDash registry and approve its access.
2. Get an API key at https://data.stalkchain.com/dashboard and paste it in **Plugins → StalkChain token card → Settings → StalkChain API key** (stored as an encrypted `secret` setting; the site needs `EMDASH_ENCRYPTION_KEY`, which EmDash already requires for secrets).
3. Optional: set **Cache minutes** (1–1440, default 10).
4. Add cards on **StalkChain cards**, paste the shortcode into posts.
5. Add one snippet to the theme:
   - any theme: copy `snippets/stalkchain-cards.js` to `public/` and add `<script type="module" src="/stalkchain-cards.js"></script>` to the post layout;
   - Astro: copy `snippets/StalkChainCard.astro` and use `<StalkChainCard kind="token" id="<mint>" />`.

Settings (no env vars; EmDash stores them per site):

| Key | Type | Default | Purpose |
|---|---|---|---|
| `apiKey` | secret | — | Site owner's StalkChain key (`sc_...`). |
| `cacheMinutes` | number | 10 | Card cache lifetime. |

## Develop

```sh
npm ci
npm run build      # emdash-plugin build → dist/ (plugin.mjs, manifest.json, index.mjs)
npm test           # validate manifest + vitest through EmDash's workerd sandbox host
npm run lint       # tsc --noEmit + manifest validation
npm run bundle     # registry tarball in dist/ (no upload)
npm run screenshots  # re-render listing/screenshots with headless Chrome
```

Tests run the built plugin through `@emdash-cms/plugin-test`'s runtime host: EmDash's production Cloudflare sandbox runner, route dispatcher (public/auth, cache headers) and Block Kit validator. All StalkChain responses are mocked with `host.http.respond()`; no test calls the network or spends credits.

To try it in a local EmDash site: `npm run dev` here, `npm install file:../path/to/apps/emdash` in the site, then `import stalkchainTokenCard from "stalkchain-token-card"` and `emdash({ sandboxed: [stalkchainTokenCard] })` in `astro.config.mjs`.

## Publish (registry)

Publishing uses the publisher's own Atmosphere (AT Protocol) account; see [NEEDS-ANTOINE.md](./NEEDS-ANTOINE.md) for the exact steps. In short:

```sh
npx emdash-plugin login <handle>
# put the DID from `npx emdash-plugin whoami` into emdash-plugin.jsonc "publisher"
npx emdash-plugin publish
```

Bump `version` in `package.json` for every release, and always when `capabilities`, `allowedHosts` or `storage` change (installed sites consented to the old contract).

Support: support@stalkchain.com · Privacy: https://data.stalkchain.com/privacy · Terms: https://data.stalkchain.com/terms
