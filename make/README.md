<p align="center"><a href="https://stalkchain.com"><img src="logo.png" width="96" alt="StalkChain"></a></p>

# StalkChain custom app for Make

App definition for [Make](https://www.make.com) (formerly Integromat), in the local-development layout of Make's
[Apps SDK](https://developers.make.com/custom-apps-documentation) (`makecomapp.json` + one IML JSON file per tab).
It wraps the read-only [StalkChain](https://stalkchain.com) research API. StalkChain never trades or moves funds.

## What's inside

| Path | Make tab |
| --- | --- |
| `general/base.iml.json` | Base (base URL `https://data.stalkchain.com/api/v1`, bearer header, error mapping, log sanitizing) |
| `connections/stalkchain/` | Connection: API key (`sc_...`), validated with `GET /api/v1/me`, labelled with the account email |
| `rpcs/listTools/` | RPC feeding the Tool dropdown from `GET /api/v1/tools` |
| `modules/tokenSafetyCheck/` | Action: Token Safety Check (`stalkchain_token_onchain`) |
| `modules/walletPortfolio/` | Action: Get Wallet Portfolio (`stalkchain_wallet_portfolio`) |
| `modules/traderLeaderboard/` | Action: Get Trader Leaderboard (`stalkchain_fomo_leaderboard`) |
| `modules/traderReport/` | Action: Get Trader Report (`stalkchain_fomo_trader_report`) |
| `modules/searchMultiTraderEntries/` | Search: Multi-Trader Entries, one bundle per token (`stalkchain_fomo_multi_trader_entries`) |
| `modules/createAlert/` | Action: Create an Alert (`stalkchain_alert_create`) |
| `modules/runAnyTool/` | Action: Run Any Tool (any of the 125+ tools) |
| `general/groups.json` | Module groups shown in the scenario editor |
| `logo.png` | 512x512 app icon |

## Import it (Antoine, about 15 minutes)

### Option A: VS Code (fastest)

1. Install the **Make Apps Editor** extension in VS Code.
2. In Make, open your profile > **API** tab, create an API token with the `apps:read` and `apps:write` scopes.
3. In VS Code run **Make Apps: Add environment** (`eu1.make.com` or `us1.make.com`) and paste the token.
4. In Make, go to **Custom Apps > Create a new app**: name `stalkchain`, label `StalkChain`, theme `#2D5BE3`, upload `logo.png`.
5. In VS Code, right-click the new app in the Make Apps sidebar > **Clone Make app to local**, then copy this folder's files over the clone (keep the clone's `origins` block in `makecomapp.json`).
6. Right-click `makecomapp.json` > **Deploy to Make**.

### Option B: by hand in the browser

1. Make > **Custom Apps** > **Create a new app** (name `stalkchain`, label `StalkChain`, theme `#2D5BE3`, icon `logo.png`).
2. **Base** tab: paste `general/base.iml.json`.
3. **Connections** > Create connection (type *Basic*, label `StalkChain`): paste `stalkchain.communication.iml.json` into *Communication* and `stalkchain.params.iml.json` into *Parameters*.
4. **Remote procedures** > Create `listTools` with the `stalkchain` connection: paste its communication file.
5. **Modules** > create each module with the ID, label, type and connection from `makecomapp.json` (type *Action* or *Search*), then paste
   `*.communication.iml.json` into *Communication*, `*.mappable-params.iml.json` into *Mappable parameters*,
   `*.interface.iml.json` into *Interface* and `*.samples.iml.json` into *Samples*.
6. **Groups** tab: paste `general/groups.json`.
7. Test in a scenario with a real API key from <https://data.stalkchain.com/dashboard>.

### Make it public

In the app's settings choose **Share** to get an invite link (private), or **Request review** to list it in Make's
public app directory. Review needs: homepage https://stalkchain.com, docs https://data.stalkchain.com/docs,
privacy https://data.stalkchain.com/privacy, terms https://data.stalkchain.com/terms, support support@stalkchain.com,
and a test API key with credits for Make's reviewer.

These files have not been deployed to Make yet; IML expressions were written against Make's docs and need one pass in
a real scenario after import.

MIT licensed.
