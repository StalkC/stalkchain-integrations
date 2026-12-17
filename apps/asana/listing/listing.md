# Asana App Directory listing: StalkChain

Fields as asked in the developer console "Submit for review" form
(https://developers.asana.com/docs/publish-your-app). Asana requires a long description of at least 250 characters.

## App name
StalkChain

## Tagline
Live crypto token and trader research on your Asana tasks.

## Short description
Attach a token or trader to a task and see live price, holders, safety and smart-money data from StalkChain. Rules can post research or turn live alerts into subtasks.

## Long description (≥ 250 characters)
StalkChain brings on-chain research into the tasks where your team decides what to look at next.

Attach a token to any task (a Solana mint, or a contract on Ethereum, Base, BNB Chain, Monad, HyperEVM or Robinhood Chain) and the task shows a live StalkChain widget: price and 24h change, market cap, total holders, a safety read (rugged flag, mint and freeze authority, named risks) and how many tracked traders and KOLs hold it right now. Attach a trader @handle instead to see realized PnL, win rate and linked wallets.

Two rule actions automate the work:
- "Add StalkChain research to task" finds the token address or @handle in a task and posts a sourced research comment, and can attach the live widget.
- "Create tasks from StalkChain alerts" turns new buys, sells, theses and whale moves from the StalkChain live feed into subtasks, filtered by trader, token, type and size, never repeating an alert.

Each user connects their own StalkChain API key from data.stalkchain.com/dashboard; lookups use calls from that plan. Keys are encrypted at rest. StalkChain is a read-only research product: it never trades, moves funds or touches wallets. Not financial advice.

## Categories
Research & Analytics; Finance; Automation (rule actions)

## Company
StalkChain — https://stalkchain.com

## URLs
- Landing page: https://stalkchain.com
- Support: https://stalkchain.com (support@stalkchain.com)
- Privacy policy: https://data.stalkchain.com/privacy
- Terms of service: https://data.stalkchain.com/terms

## Setup instructions (for reviewers and users)
1. In a project, open a task and choose "Add StalkChain research" (or add the StalkChain app to the project).
2. Sign in with Asana when the window opens, then paste a StalkChain API key from https://data.stalkchain.com/dashboard and press Connect.
3. Paste a token address (for example `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`) or `@handle` into the lookup. The widget appears on the task.
4. Optional: Customize > Rules > add "Add StalkChain research to task" or "Create tasks from StalkChain alerts".

## Assets
- Icon: `icon-512.png` (512×512) and `icon-256.png` (256×256), from the StalkChain brand logo.
- App images: `screenshots/1-token-widget.png` … `5-rule-comment.png` (1440×900), rendered from the app's own widget, lookup, rule form and comment builders with illustrative sample values (`npm run screenshots`).
- Screencast: record after deploy (see NEEDS-ANTOINE.md).
