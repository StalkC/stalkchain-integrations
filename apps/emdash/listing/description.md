Show live StalkChain data inside your posts. Add a Solana token or a tracked trader once in the admin, paste the shortcode the plugin gives you, and readers see a card that keeps itself up to date.

**Token card:** price, 24h change, market cap, total on-chain holders, a safety read (mint and freeze authority, LP burned, sniper and insider share, rug flag, risk score) and how many tracked traders hold the token, with their combined value.

**Trader card:** all-time PnL, win rate over closed positions, portfolio value, followers and top holdings for any trader StalkChain tracks.

How it works:

- Data is fetched on the server with **your own StalkChain API key**, stored encrypted in the plugin settings. The key never reaches the browser.
- Cards are cached (10 minutes by default, configurable). When StalkChain is slow or down, the last good card is shown marked as cached; with nothing cached, a small "live data unavailable" card is shown instead of an error.
- Only cards an editor added in the admin are served, so visitors cannot make your key pay for other lookups.
- The plugin asks for one permission: network access to `data.stalkchain.com`.

You need a StalkChain Data account and API key: https://data.stalkchain.com/dashboard. Each refresh uses calls from your plan (a token card is about 2 calls, a trader card about 4).
