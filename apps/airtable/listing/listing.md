# Airtable Marketplace listing: StalkChain enrich

Fields follow https://airtable.com/developers/extensions/guides/submit-to-marketplace (checked 2026-12-17).

## General

- **Name:** StalkChain enrich
- **Icon:** `listing/icon.png` (512x512, the StalkChain logo; Airtable wants a square image 200-1000 px)
- **Publisher name:** StalkChain
- **Publisher icon:** `listing/publisher-icon.png` (256x256)

## Marketplace listing

**Short description (one sentence):**
Fill a table of Solana tokens or wallets with live StalkChain data: price, holders, safety, tracked-trader holders and wallet PnL.

**Long description:**

StalkChain enrich turns a column of crypto addresses into a research table.

Pick a table and the field that holds Solana token mints or wallet addresses, choose the data you want, and the extension fills each record from the StalkChain Data API.

For tokens:
- Price, 24h change and liquidity (one call covers 50 tokens)
- Total on-chain holders, market cap, risk score and named risks, rugged flag, live mint authority, top-10 holder share
- Organic score and label, verified status
- How many tracked traders and KOLs hold the token, what they hold in dollars, and their share of all holders (Solana and EVM)

For wallets:
- Realized, unrealized and total PnL, win rate, tokens traded (Solana)
- Portfolio value, number of holdings and largest holding across Solana, Ethereum, Base, BSC, Monad, HyperEVM and Robinhood Chain

Before anything runs, the extension shows how many records it will fill, how many API calls that takes and an estimate of the credits it will use, priced live by StalkChain. You set a credit limit and the run stops there. Progress is shown as it goes, results are saved every 50 addresses, and you can stop at any time. Duplicate addresses are looked up once, and records that already have values are skipped unless you choose to overwrite.

You map each output to an existing field or let the extension create a correctly typed field (currency, number, percent, checkbox or text).

You need a StalkChain API key (create one at https://data.stalkchain.com/dashboard). Keep it in the base for everyone, or in your browser only.

Only the addresses in the field you choose are sent to data.stalkchain.com. Nothing else in the base leaves Airtable. StalkChain is read-only research data: the extension never trades or moves funds.

- **Screenshots** (1600x1000 PNG, rendered from the extension's own components with a mock grid):
  1. `screenshots/setup.png`: pick a table, the address field and the outputs
  2. `screenshots/estimate.png`: records, calls and credit estimate before running
  3. `screenshots/running.png`: progress while values are written
  4. `screenshots/settings.png`: API key and where it is stored
- **Video:** optional, not provided yet (see NEEDS-ANTOINE.md).
- **Categories (if asked):** Finance, Data enrichment, Integrations

## Support

- **Support email:** support@stalkchain.com
- **Support URL:** https://stalkchain.com
- **Privacy policy:** https://data.stalkchain.com/privacy
- **Terms of service:** https://data.stalkchain.com/terms

## External services (reviewer form)

| Service | How it is used | Why it is needed |
|---|---|---|
| StalkChain Data API, https://data.stalkchain.com | `POST /api/v1/tools/<tool>` with the addresses from the chosen field and the user's API key; `POST /api/v1/quote` to price the run (free); `GET /api/v1/me` to check the key | It is the data source the extension exists for. Only the address values are sent; no other base data. |

Tools called: `stalkchain_token_prices`, `stalkchain_token_onchain`, `stalkchain_token_quality`, `stalkchain_fomo_kol_holders`, `stalkchain_wallet_pnl`, `stalkchain_wallet_portfolio`. All read-only.
