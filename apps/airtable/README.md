# StalkChain enrich (Airtable extension)

An Airtable extension that fills a table of Solana token mints or wallet addresses with StalkChain data. Built with the Blocks SDK (`@airtable/blocks` 3.0.1, React 19) as a **data extension**, the format the Airtable Marketplace takes through `block submit`.

> **Format check (2026-12-17).** Airtable now has two extension kinds. *Data extensions* (Blocks SDK, `@airtable/blocks/base`) are the ones listed in the Marketplace: the submission guide (https://airtable.com/developers/extensions/guides/submit-to-marketplace) still uses `block submit`. *Interface extensions* (`@airtable/blocks/interface`) live inside Interface pages, are released per base with `block release`, and have no Marketplace submission path; Airtable's own FAQ also says they cannot store third-party credentials safely. So this is a data extension.

## What it does

1. Pick a table (and optionally a view) and the field holding the addresses. Choose whether it holds **token mints** or **wallets**.
2. Tick the outputs you want. Each maps to an existing compatible field or a new field the extension creates with the right type.
3. **Estimate credits**: the extension dedupes addresses, works out the calls (prices are batched 50 mints per call), prices them with StalkChain's free `POST /api/v1/quote` and shows records, calls, credits and your balance. Records that already have values are skipped unless you tick overwrite.
4. **Run enrichment** with a credit limit. Every call carries `X-Max-Credits` so the API refuses anything pricier than quoted. Results are written after every 50 addresses, in batches of 50 records, under Airtable's 15 writes/second limit. You can stop at any time; fetched data is kept.

| Output | Tool | Credits | Covers |
|---|---|---|---|
| Price, 24h change, liquidity | `stalkchain_token_prices` | 250 per 50 mints | Solana |
| Symbol, total holders, market cap, risk score, risk flags, rugged, mint authority live, top-10 share | `stalkchain_token_onchain` | 250 per token | Solana |
| Organic score, organic label, verified | `stalkchain_token_quality` | 250 per token | Solana |
| Tracked traders holding, their USD value, their share of holders | `stalkchain_fomo_kol_holders` | 500 per token | Solana + EVM |
| Realized, unrealized and total PnL, win rate, tokens traded | `stalkchain_wallet_pnl` (`includeHoldings: false`) | 250 per wallet | Solana |
| Portfolio value, holdings count, largest holding | `stalkchain_wallet_portfolio` | 500 per wallet (7 chains) | Solana + EVM |

Prices come from `openapi/openapi.json` (`x-credits`, `x-cost-note`); the live quote is used when available. `test/openapi.test.ts` fails if a tool, argument or price drifts from the spec. The extension never calls trading or agent tools.

Rate limiting: at most 2 calls in flight and 250 ms between call starts. `429` and retryable errors are retried up to 3 times, honouring `retry_after_seconds` / `Retry-After`. `401`, `402` and `403` stop the run (bad key or no credits); other per-address errors (for example an unknown mint) are counted and the run continues.

## The API key

Each user brings their own StalkChain key (https://data.stalkchain.com/dashboard). The settings screen (gear outside the extension frame, or **API key** in the header) checks it against `GET /api/v1/me` and offers two places to keep it:

- **This base, shared** (`globalConfig`). **Every collaborator of the base who opens the extension uses this key and can read it**, because globalConfig is synced to all users of the installation. Only editors and above can save it. Use this when the base belongs to one team that shares one StalkChain plan.
- **This browser only** (`localStorage`, keyed by base id). The Blocks SDK has no per-user storage, so this is the per-user option: the key never leaves the browser and is not visible to collaborators. Each collaborator adds their own. A browser key wins over the shared key.

Only the address values in the chosen field are sent to `data.stalkchain.com`. The extension loads only the input field and the target fields.

## Develop

Needs Node 22+.

```sh
npm ci
npm run build     # tsc (app + tests) and an esbuild bundle with the same targets as `block release`
npm test          # vitest: core logic, fetch-mocked runs, UI components in jsdom, openapi contract
npm run lint      # eslint (typescript-eslint, react-hooks, no eval)
npm run screenshots   # re-render listing/screenshots with headless Chrome (off-screen)
```

Tests never call the paid API: every StalkChain request is a mocked `fetch`.

To run it inside Airtable you need the Airtable CLI and a `.block/remote.json` (not committed; see NEEDS-ANTOINE.md):

```sh
npm install -g @airtable/blocks-cli
block set-api-key            # Airtable personal access token with block:manage scope
block run                    # serves https://localhost:9000; paste the URL into the extension's "Edit extension" dialog
```

### Layout

- `frontend/index.tsx`: `initializeBlock` entry (`block.json` points here).
- `frontend/App.tsx`: wires the SDK (base, globalConfig, records, permissions, field creation) to the views.
- `frontend/core/`: no SDK imports, all unit tested. `outputs.ts` (tools, args, field pickers), `plan.ts` (dedupe, chunking, skips, estimate), `runner.ts` (rate limit, retries, credit cap, batched writes), `stalkchain.ts` (client vendored from `packages/cli/src/sdk.ts`), `keyStore.ts`, `fields.ts`, `address.ts`.
- `frontend/ui/`: presentational React components (`EnrichView`, `SettingsView`) and the stylesheet. SDK v3 ships no UI kit, so the extension styles plain elements to match Airtable.
- `preview/`: screenshot harness rendering the real components with sample state.
- `listing/`: Marketplace copy, icons, screenshots, reviewer instructions, example base CSV.

## Release and submit

See `NEEDS-ANTOINE.md` for the exact steps. In short: create the extension in an Airtable base, add `.block/remote.json`, `block release` to test, then `block submit` and fill in the form with `listing/listing.md`.

No backend, no Worker and no secrets: the extension runs entirely in Airtable's iframe and calls the StalkChain API directly (it allows CORS from any origin for `authorization`, `content-type`, `x-max-credits`).
