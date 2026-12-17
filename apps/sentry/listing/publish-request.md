# Sentry "Publish Request Questionnaire" answers

Sentry → Settings → Developer Settings → StalkChain → Publish. The form (from getsentry/sentry `sentryAppPublishRequestModal.tsx`) asks the six questions below; all are required. Sentry also refuses the request unless a logo and, for integrations with UI components, an icon are uploaded.

**1. Provide a description about your integration, how this benefits developers using Sentry along with what’s needed to set up this integration.**

StalkChain adds Solana on-chain context to Sentry issues. Developers building wallets, DEX front ends, trading bots and payment flows on Solana often see errors that are caused by the token or wallet involved rather than by their code: a token whose issuer froze accounts (AccountFrozen), a pool too thin to fill a swap (slippage exceeded), or a wallet created minutes earlier by a bot. When an issue's event carries a token mint or wallet address (as a tag such as token.mint or wallet, an event context, or user.id), StalkChain reads the latest event and comments on the issue with token safety (freeze and mint authority, rugged flag, holder concentration), token quality (verified, organic vs wash volume), executable liquidity and price impact, optional deployer history, and wallet age and funding. It also offers an alert rule action ("StalkChain: add on-chain context") and an issue link ("Link Issue → StalkChain") that checks the addresses on an issue or one the user enters and links a report page.
Setup: install from Sentry, paste a StalkChain API key (https://data.stalkchain.com/dashboard) on the page Sentry redirects to, then tag events with the mint and wallet. Permissions: Issue & Event Read & Write only (read the latest event, add a comment). Webhooks: issue. Each organization uses its own StalkChain key, stored encrypted; uninstalling deletes it immediately.

**2. Provide a one-liner describing your integration.**

Adds Solana token safety, liquidity, deployer history and wallet age to Sentry issues that carry a token mint or wallet address.

**3. Select what category best describes your integration.**

Debugging

**4. Link to your documentation page.**

https://github.com/StalkC/stalkchain-integrations/tree/main/apps/sentry (replace with a stalkchain.com docs page if one is published first)

**5. Email address for user support.**

support@stalkchain.com

**6. Link to a video showing installation, setup and user flow for your submission.**

TODO (Antoine): record and paste the URL. Show: install from Sentry → paste key on the setup page → a new issue tagged with token.mint gets the StalkChain comment → Link Issue → StalkChain → report page → adding the alert action to a rule.
