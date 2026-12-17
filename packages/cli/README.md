<p align="center"><a href="https://stalkchain.com"><img src="https://raw.githubusercontent.com/StalkC/stalkchain-plugin/main/assets/logo.png" width="96" alt="StalkChain"></a></p>

# stalkchain

The official CLI and Node.js SDK for [StalkChain](https://stalkchain.com): Solana token safety checks, wallet portfolios across 7 chains, smart-money trader leaderboards and 125+ read-only on-chain research tools.

StalkChain is read-only research. It never trades or moves funds.

## Install

```bash
npm install -g stalkchain      # CLI
npm install stalkchain         # SDK
```

Requires Node.js 18+. No runtime dependencies.

## Get an API key

Create a key (starts with `sc_`) at <https://data.stalkchain.com/dashboard>, then:

```bash
stalkchain login               # prompts for the key, checks it, saves it to ~/.config/stalkchain/config.json (mode 0600)
# or
export STALKCHAIN_API_KEY=sc_...
```

## CLI

```bash
stalkchain me                                        # balance, calls left, usage
stalkchain tools                                     # every tool
stalkchain tools --search "who holds this token"     # free catalog search, no key needed
stalkchain token DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263     # Solana token safety (holders, LP burn, authorities, snipers, risk)
stalkchain wallet 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 --chains ethereum,base
stalkchain leaderboard --window 7d --limit 20        # top traders by PnL
stalkchain call stalkchain_token_info chain=solana address=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263
stalkchain call stalkchain_fomo_multi_trader_entries --json '{"windowMinutes":60,"minTraders":3}'
```

`key=value` values that look like JSON (numbers, `true`, arrays) are parsed as JSON. Options for any paid call:
`--max-credits <n>` refuses a call estimated above n credits, `--idempotency-key <k>` makes retries free.
Output is JSON, so it pipes into `jq`.

## SDK

```js
import { StalkChain, StalkChainError } from 'stalkchain';

const sc = new StalkChain({ apiKey: process.env.STALKCHAIN_API_KEY });

const token = await sc.call('stalkchain_token_onchain', { token: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' });
const board = await sc.leaderboard('30d', 10);
const tools = await sc.listTools();
const price = await sc.quote('stalkchain_wallet_portfolio', { wallet: '0x...' }); // free

try {
  await sc.call('stalkchain_fomo_trader_report', { trader: 'unipcs' }, { maxCredits: 1000 });
} catch (err) {
  if (err instanceof StalkChainError) console.error(err.status, err.code, err.nextSteps);
}
```

## Links

- Website: <https://stalkchain.com>
- API docs: <https://data.stalkchain.com/docs> and [OpenAPI](https://data.stalkchain.com/api/v1/openapi.json)
- MCP server for Claude, ChatGPT and other AI clients: `https://data.stalkchain.com/mcp`
- Privacy: <https://data.stalkchain.com/privacy> · Terms: <https://data.stalkchain.com/terms>
- Support: support@stalkchain.com

MIT licensed.
