# Slack Marketplace listing: StalkChain

Paste these into https://api.slack.com/apps → StalkChain → **Submit to Slack Marketplace** (and **Basic Information → Display Information**). Fields marked (manifest) are already set by `manifest.yaml`.

## App identity

| Field | Value |
|---|---|
| App name (manifest) | StalkChain |
| Short description, 10 words max (manifest) | Smart-money crypto research on tokens, traders, wallets and alerts |
| Background color (manifest) | `#1b237a` |
| App icon | `listing/icon-512.png` (512×512 PNG, from `make/logo.png`) |
| Categories (manifest) | Finance, Analytics |
| Languages (manifest) | English |
| Pricing (manifest) | Free and paid plans available (the app is free; StalkChain data uses the workspace's StalkChain credits, $5 free credit on signup, no card) |

## Long description (manifest)

StalkChain brings smart-money crypto research into the channels where your team already talks.

*Look things up without leaving Slack*
• `/stalkchain token <mint>`: a quality card for a token: organic score, verified status, mint and freeze authority, top-holder and developer concentration, organic versus total volume.
• `/stalkchain trader <handle>`: a tracked trader's public track record: PnL, win rate, wallets and current holdings.
• `/stalkchain wallet <address>`: what any Solana or EVM wallet holds and what it is worth, across Solana, Ethereum, Base, BNB Chain, Monad, HyperEVM and Robinhood Chain.

*Token links that explain themselves*
Paste a stalkchain.com, DexScreener or Solscan token link and StalkChain adds a card with the token's quality read under the message.

*Your alerts, in the channel you choose*
Price, smart-money, insider, cluster, lock and liquidity alerts you create on StalkChain are posted to the alerts channel you pick, once each.

StalkChain is read-only research: it never trades, never asks for a wallet and never reads your messages. Each workspace connects its own StalkChain API key from data.stalkchain.com, which is stored encrypted.

**About StalkChain (for readers new to it):** StalkChain Data (data.stalkchain.com) is a crypto research API. It resolves social-trading handles to their real wallets and reports their PnL, holdings and trades, and it checks tokens for real versus wash-traded volume, holder concentration and launch risks across Solana and the major EVM chains.

## Links

| Field | Value |
|---|---|
| Landing page (manifest) | https://slack.stalkchain.com/ |
| Direct install URL (manifest) | https://slack.stalkchain.com/slack/install |
| Support URL (manifest) | https://stalkchain.com |
| Support email (manifest) | support@stalkchain.com |
| Privacy policy (manifest) | https://data.stalkchain.com/privacy |
| Terms of service | https://data.stalkchain.com/terms |

## Screenshots (1600×1000 PNG, under 2 MB each)

Rendered from the app's real Block Kit output (`npm run screenshots`) with example data. Replace with captures from the production app in a real workspace before submitting if Slack asks for them (the guidelines say "show your production app in action").

1. `screenshots/1-token-command.png`: "Check a token before the call": `/stalkchain token` quality card.
2. `screenshots/2-trader-command.png`: "Research a trader before you follow": `/stalkchain trader` track record.
3. `screenshots/3-wallet-command.png`: "See what any wallet holds": `/stalkchain wallet` across chains.
4. `screenshots/4-link-unfurl.png`: "Token links explain themselves": card under a Solscan link.
5. `screenshots/5-alerts-channel.png`: "Your StalkChain alerts in one channel".
6. `screenshots/6-app-home.png`: "Connect your key and pick a channel": App Home and settings.

Video (optional, recommended by Slack): 30–90 s public YouTube link with captions showing the same six steps.

## Scopes and why each is needed

| Scope | Why StalkChain needs it |
|---|---|
| `commands` | Adds the `/stalkchain` slash command (token, trader and wallet lookups). |
| `chat:write` | Posts fired StalkChain alerts to the alerts channel the workspace picks. |
| `chat:write.public` | Posts alerts to a public alerts channel without asking an admin to invite the bot first. Private channels still need an invite. |
| `links:read` | Receives `link_shared` events for stalkchain.com, dexscreener.com and solscan.io links only (the unfurl domains), so it can add a token card. It does not read other messages. |
| `links:write` | Adds the token card to those links with `chat.unfurl`. |
| `users:read` | Checks whether the person changing settings is a workspace admin or owner before saving the workspace's StalkChain API key or alerts channel. |

No user token scopes. No message history, file, or admin scopes.

## Data handling (security review answers)

- **Data stored:** per workspace: the Slack bot token (Cloudflare KV), the StalkChain API key (AES-256-GCM encrypted, bound to the team id), the alerts channel id, on/off settings, and short-lived dedupe markers for posted alerts (expire after 30 days). No message content, no user profiles.
- **Data sent to StalkChain:** only what a user types into `/stalkchain` (a token, handle or wallet), the token address from a shared stalkchain.com/DexScreener/Solscan link, and the workspace's API key as a bearer token. Nothing else from Slack.
- **Retention and deletion:** uninstalling the app (`app_uninstalled`) deletes the bot token and the stored StalkChain key at once. An admin can also remove the key with "Disconnect" in App Home.
- **Request verification:** every request to `/slack/events` is checked against `X-Slack-Signature` with the signing secret and a 5-minute timestamp window; OAuth uses a server-side `state` parameter.
- **Tokens:** never logged, never sent to clients, stored only in Cloudflare KV; secrets live in Cloudflare Worker secrets.
- **Hosting:** Cloudflare Workers (global), HTTPS only.
- **No financial transactions:** StalkChain is read-only research. The app cannot trade, move funds, sign transactions or connect wallets (Slack Marketplace rules exclude crypto transactions; this app has none).
- **No AI training:** Slack data is not used to train models.

## Reviewer test instructions

1. Install from https://slack.stalkchain.com/slack/install into the review workspace.
2. Open the StalkChain app → **Home** → **Connect API key**. Paste the test key: `<Antoine: put a dedicated reviewer key with credits here in the submission form, not in git>`. Pick any public channel as the alerts channel. Save.
3. In any channel run:
   - `/stalkchain help`
   - `/stalkchain token DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`
   - `/stalkchain token 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 base`
   - `/stalkchain trader unipcs`
   - `/stalkchain wallet 5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9`
4. Paste `https://solscan.io/token/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` in a message: a token card appears under it.
5. Alerts: the test key has a price alert set to fire during review; it is posted to the alerts channel within 5 minutes of firing.
6. Uninstall the app: the stored key is deleted.
