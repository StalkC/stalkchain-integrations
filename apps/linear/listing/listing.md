# Linear Integration Directory listing: StalkChain

Submit with the form linked from https://linear.app/developers/integration-directory
(Google Form: https://docs.google.com/forms/d/e/1FAIpQLSdYKtml_JsVv-sXuP4_eiT-l-8K6IaoEQrxdAP_7w-mb1-hSQ/viewform)
and email the assets to integrations@linear.app.

## Fields

- **Integration name:** StalkChain
- **Tagline (short description):** Turn on-chain alerts into Linear issues and get research on any Solana token or trader you mention.
- **Category (suggested; pick the closest option the form offers):** Data & analytics, else Automation
- **Developer / company:** StalkChain
- **Website:** https://stalkchain.com
- **Support:** https://stalkchain.com · support@stalkchain.com
- **Privacy policy:** https://data.stalkchain.com/privacy
- **Terms:** https://data.stalkchain.com/terms
- **Install URL:** https://<worker-host>/ (the "Add to Linear" button starts OAuth)
- **Docs:** https://github.com/StalkC/stalkchain-integrations/tree/main/apps/linear

## Overview

StalkChain tracks what crypto traders actually do on-chain: which tokens smart money buys, who holds what, and which launches look organic. The StalkChain integration brings that into Linear for research and trading teams. Alerts you set in StalkChain become Linear issues the moment they fire, and any issue that mentions a Solana token or a trader gets a research summary from StalkChain, so the team decides with the data in front of them.

## How it works

**Alerts become issues.** When one of your StalkChain alerts fires (a price threshold, several tracked traders buying the same token, insiders moving supply, a liquidity drop), StalkChain creates an issue in the team you chose, labelled StalkChain, with the token, chain, what triggered it and a link to the explorer. Each alert creates one issue, never a duplicate. Teams that want more can also file live feed activity, filtered by type, chain, trader and size.

**Research on mention.** Paste a Solana token mint, or write `trader:handle`, in an issue or comment. StalkChain replies with a comment covering token quality (organic volume score, mint and freeze authority, holder concentration, developer balance) and the tracked traders who hold it, and attaches a link card to the issue. For a trader you get their public track record: PnL, win rate and closed positions.

**Your own key.** Each workspace connects its own StalkChain API key, stored encrypted. StalkChain is read-only: it never trades and never changes anything outside the issues and comments it creates.

## Configure

1. Click **Add to Linear** and approve access as a workspace admin. StalkChain installs as an app user, so its issues and comments are clearly marked.
2. Paste your StalkChain API key from https://data.stalkchain.com/dashboard.
3. Choose the team that should receive alert issues and, if you like, switch on live feed activity and its filters.
4. Create alerts in StalkChain (through the StalkChain MCP connector in your AI assistant, or the API tool `stalkchain_alert_create`). Fired alerts appear in Linear within five minutes.

## Assets (in this folder)

- `icon-color-320.png`: colour icon, 320 x 320
- `icon-white-320.png`: monochrome white icon, 320 x 320, transparent background
- `screenshots/1-alert-issue.png`, `screenshots/2-research-comment.png`, `screenshots/3-settings.png`: showcase images, 1600 x 1000

Regenerate the showcase images with `npm run showcase` (needs the Playwright CLI and its Chromium).
