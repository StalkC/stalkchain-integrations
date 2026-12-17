# Notion Marketplace listing: StalkChain

Fields as asked by Notion's "Publish a connection" form (Developer portal → Configuration → Publish to Marketplace, or notion.so/profile/connections → Listings → Connections). Notion does not publish character limits or image sizes for listings; the values below stay short and use 16:9 images.

## Name
StalkChain

## Tagline (short description, under 80 characters)
Live token, wallet and trader data in your Notion watchlists

## Description
StalkChain turns a Notion database into a live crypto watchlist.

Add a token mint or wallet address per row. StalkChain fills each row with price, market cap, total on-chain holders, how many tracked traders hold it, top-10 holder share, organic volume score, risk flags and a short due-diligence brief, on a schedule you pick (hourly, every 6 hours, daily) or the moment you tick "Refresh".

Wallet rows show the wallet's total value across Solana, Ethereum, Base, BNB Chain, Monad, HyperEVM and Robinhood Chain, with its largest holdings.

The trader reports database writes a full report page for any tracked trader handle: realised PnL, win rate, holdings and recent positions, every number with its sample size.

How it works
1. Add StalkChain to Notion and share one page with it.
2. Paste your StalkChain API key (data.stalkchain.com/dashboard). It is stored encrypted, for your workspace only.
3. StalkChain creates two databases in that page: "StalkChain watchlist" and "StalkChain trader reports".

StalkChain is read-only research data. It never trades, never moves funds and gives no buy or sell advice. Lookups are billed to your own StalkChain plan.

## Categories / tags
Primary: Finance. Tags: Research, Crypto, Data, Automation, Databases.

## Pricing
Free to install. Data calls use the user's own StalkChain plan or credit pack (https://data.stalkchain.com/#plans).

## Logo / icon
- `icon-512.png` (512×512 PNG), also `icon-256.png`, `icon-128.png`. Source: `make/logo.png` (StalkChain brand).

## Listing images (1920×1080 PNG, in order)
1. `screenshots/01-watchlist.png`: a filled watchlist database.
2. `screenshots/02-report.png`: a trader report page.
3. `screenshots/03-settings.png`: the settings page (key, page, schedule).
4. `screenshots/04-landing.png`: what it does and "Add to Notion".

Screens 1 and 2 are HTML mock-ups of the Notion views with example data (labelled on the image). Replace them with real captures from a connected workspace before submitting (see NEEDS-ANTOINE.md).

## URLs
- Website: https://stalkchain.com
- Support: https://stalkchain.com (support@stalkchain.com)
- Privacy policy: https://data.stalkchain.com/privacy
- Terms of use: https://data.stalkchain.com/terms
- Install / authorization URL: https://notion.stalkchain.com/oauth/start
- OAuth redirect URI: https://notion.stalkchain.com/oauth/callback

## Capabilities requested
- Read content, Update content, Insert content (to create and fill the two databases and write report pages).
- No comment access. User information: none (the worker only stores workspace id and name).
