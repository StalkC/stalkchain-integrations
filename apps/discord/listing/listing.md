# Discord App Directory listing: StalkChain

`npm run configure` sets the Description, Tags and icon from `manifest.json`. Paste the rest into the [Developer Portal](https://discord.com/developers/applications). **Discovery Settings** only appears once the app is verified. `npm run lint` checks the lengths below.

## Name

StalkChain

## Description

General Information > Description. Shown on the app's profile. Max 400 characters.

```text
Read-only crypto research in your server. Check a token, open a wallet, look up a trader, or see what several tracked traders just bought.

Start with /stalkchain help. Setup guide: https://discord.stalkchain.com/setup
```

## Tags

General Information > Tags. Max 5, 20 characters each. The App Directory has no separate category field in Discord's current docs; tags do that job.

```text
crypto
solana
research
trading data
wallets
```

## Summary

Discovery Settings > Summary. Shown in search results. Max 200 characters.

```text
Someone just posted a contract address? Check the token, the wallet behind it and what tracked traders are buying, without leaving the chat. Read-only.
```

## Expanded description

Discovery Settings > Application Description. Markdown works.

```markdown
**Check it before the chat piles in.** StalkChain answers the questions every crypto server asks, right in the channel.

**What you can look up**
- `/stalkchain token`: is the volume real or wash-traded? See the organic score, mint and freeze authority, holder concentration, market cap and liquidity for a Solana token. For 0x tokens, see price, market cap and liquidity.
- `/stalkchain wallet`: what any wallet holds and what it is worth, across Solana, Ethereum, Base, BNB Chain, Monad, HyperEVM and Robinhood Chain.
- `/stalkchain trader`: one tracked trader's PnL, win rate, best and worst closes, and top holdings.
- `/stalkchain traders`: the most profitable tracked traders over 24 hours, 7 days, 30 days or all time.
- `/stalkchain smart-money`: tokens that three or more tracked traders bought in the same window.

Add `private:True` to see an answer alone.

**Get started**
1. Add StalkChain to your server or your own account.
2. Create an API key at data.stalkchain.com/dashboard.
3. Run `/stalkchain connect` and paste the key on the private page it opens.

One key can serve the whole server, or each member can connect their own. The app is free. Lookups use the connected key's StalkChain credits.

**Safe to add**
- No permissions, and no access to your messages or member list.
- Read-only: it cannot trade, move funds or connect a wallet.
- Keys are stored encrypted. Delete yours any time with `/stalkchain disconnect`.

StalkChain shows market data, not financial advice.
```

## Languages

English, US

## Links

| Field | Value | Checked 2026-12-24 |
|---|---|---|
| Website | https://stalkchain.com | 200 |
| Setup guide | https://discord.stalkchain.com/setup | Not live yet: DNS does not resolve until this Worker is deployed |
| Terms of Service | https://data.stalkchain.com/terms | 200 |
| Privacy Policy | https://data.stalkchain.com/privacy | 200, but it does not cover this app yet (NEEDS-ANTOINE.md step 1) |
| Install link | https://discord.com/oauth2/authorize?client_id=APPLICATION_ID | Needs the application ID; https://discord.stalkchain.com/install redirects there |
| Support server | none found | Needs a Community server (NEEDS-ANTOINE.md) |

Also checked:

| URL | Result |
|---|---|
| https://data.stalkchain.com/docs | 308 to https://stalkchain.com/docs, which is 200 |
| https://data.stalkchain.com/dashboard | 307 to the login page, 200 |
| https://stalkchain.com/terms and https://stalkchain.com/privacy | 404. Do not use these. |

**Setup guide:** no Discord guide existed, so this Worker serves one at `/setup` (source: `setupPage()` in `src/pages.ts`). Host it there; it goes live with the deploy. If you want it in the docs too, publish the same text at `https://stalkchain.com/docs/discord` (404 today).

External Links (max 5): Website, Setup guide, API docs (https://stalkchain.com/docs), X (https://x.com/StalkHQ), GitHub (https://github.com/StalkC/stalkchain-integrations).

## Images

| Asset | Requirement in Discord's docs | File |
|---|---|---|
| App icon | 1024×1024 (shown in the portal) | `listing/icon-1024.png`, enlarged from the 512 px `make/logo.png`. Replace it if you have a larger original. |
| Media carousel | Up to 5 images or YouTube videos. **Discord's docs give no pixel size or file limit**, so these are 1920×1080 (16:9). Check them with **Preview App Directory**. | below |

Checklist, in carousel order (the first one matters most):

- [ ] `screenshots/1-token.png`: Check a token before you talk about it
- [ ] `screenshots/2-smart-money.png`: See what several traders just bought
- [ ] `screenshots/3-wallet.png`: Open any wallet
- [ ] `screenshots/4-traders.png`: Find traders worth watching
- [ ] `screenshots/5-help.png`: Set up in two minutes

They are rendered from the app's real message code with example data, and say so. Discord recommends showing the app in a real server, so swap in real captures once it is live. Optional: replace the last one with a short YouTube demo.
