# StalkChain for Sentry: listing copy

- **Name:** StalkChain
- **Tagline:** Solana on-chain context on your Sentry issues.
- **Category (Sentry publish form):** Debugging (`debugging`)
- **Author:** StalkChain
- **Support:** https://stalkchain.com (support@stalkchain.com)
- **Privacy policy:** https://data.stalkchain.com/privacy
- **Terms:** https://data.stalkchain.com/terms
- **Install link (after publication):** https://sentry.io/sentry-apps/stalkchain/external-install/
- **Logo:** `logo-512.png` (PNG, 512×512, transparent corners) · **Icon:** `icon-512.png` (RGBA, black and transparent only)
- **Screenshots:** `screenshots/01-issue.png` (comment on an issue), `02-report.png` (linked report), `03-alert.png` (alert action), `04-settings.png` (connect your key)

## Short description

When a Sentry issue carries a Solana token mint or wallet, StalkChain comments with token safety, liquidity, deployer history and wallet age, so you can tell a rugged or illiquid token from a bug in your code.

## Long description

StalkChain adds Solana on-chain context to Sentry issues for teams building wallets, DEX front ends, trading bots and payment flows on Solana.

When an issue's event carries a token mint or wallet address (a tag such as `token.mint` or `wallet`, a context such as `trade.inputMint`, or `user.id`), StalkChain comments on the issue with:

- **Token safety:** freeze and mint authority still live, flagged as rugged, top-10 holder concentration, risk score.
- **Token quality:** verified or not, and how much of the volume is organic rather than wash trading.
- **Liquidity:** real executable sell depth and the price impact of a $1K sell, so slippage errors make sense.
- **Deployer history (optional):** how many tokens the deployer launched, how many died, and whether it dumps at launch.
- **Wallet age and funding:** when the wallet first appeared, who funded it, and whether funds came through a single-use hop wallet.

Three ways to use it:

1. **Every new issue** gets the comment automatically (can be turned off).
2. **Alert rules:** add the action "StalkChain: add on-chain context" and choose what to check.
3. **Link Issue → StalkChain:** check the addresses on an issue, or paste any mint or wallet, and get a linked report.

StalkChain runs on your own StalkChain API key (create one at https://data.stalkchain.com/dashboard), stored encrypted per Sentry organization. It needs only Issue & Event read and write access: read the latest event, add a comment. StalkChain is read-only research data, not financial advice.

## Setup (for the listing and docs)

1. Install StalkChain from Sentry → Settings → Integrations.
2. Paste your StalkChain API key on the page Sentry opens, choose what to check, Save.
3. Tag events with the mint and wallet involved: `Sentry.setTag("token.mint", mint)`, `Sentry.setTag("wallet", wallet)`.
4. Optional: add the StalkChain action to an alert rule.
