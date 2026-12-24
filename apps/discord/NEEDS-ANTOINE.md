# NEEDS ANTOINE: StalkChain for Discord

The code, commands, setup guide and listing copy are ready. Nothing is deployed and no Discord app exists yet. These steps need your logins. Discord lists no minimum number of servers for verification or for the App Directory.

## A. Decide first

1. **Update the privacy policy.** Discord requires it to describe what the app stores. https://data.stalkchain.com/privacy does not mention Discord, and it says API keys are "stored only as a hash", which is not true for keys connected here (they are encrypted so the app can use them). Suggested section:

   > **Using StalkChain from Discord.** When you connect an API key to the StalkChain Discord app, we store that key encrypted, with the ID of the Discord server or user it belongs to. When someone runs a command, Discord sends us their user ID and username, the server ID and what they typed. We use the IDs to find the right key and the text to answer the command. We do not receive or store messages or member lists. Run `/stalkchain disconnect` to delete a key. We also delete a personal key when you remove the app from your Discord account, and any key that has not been used for 90 days. The app runs on Cloudflare.

2. **Check the Premium Apps rule.** Discord's [Developer Policy](https://support-dev.discord.com/hc/en-us/articles/8563934450327-Discord-Developer-Policy) says apps with paid features must also sell them through Discord at the same or a lower price, where Discord supports that kind of product. This app sells nothing and has no paid tier, but its lookups use StalkChain credits. My reading is that credits bought for the StalkChain API are a separate product. Discord could disagree, so ask [developer support](https://support-dev.discord.com/hc/requests/new) if you want certainty before applying.
3. **Check the live trade feed.** On 2026-12-24 `stalkchain_fomo_multi_trader_entries` returned 0 trades scanned for the last 24 hours, and the trader leaderboard was a snapshot from 2026-12-21. The bot says so honestly, but `/stalkchain smart-money` will look empty to a reviewer until the feed is back.

## B. Create the Discord app

4. Turn on two-factor authentication for your Discord account and verify its email. Every member of the developer team needs both.
5. At https://discord.com/developers/teams create a team (for example "StalkChain") with yourself as owner. The owner is the person who does the identity check.
6. At https://discord.com/developers/applications choose **New Application**, name it `StalkChain`, and pick that team.
7. On **General Information**, copy the **Application ID** and **Public Key** into `apps/discord/wrangler.toml`. Both are public values.
8. On the same page, set **Terms of Service URL** to `https://data.stalkchain.com/terms` and **Privacy Policy URL** to `https://data.stalkchain.com/privacy`. Save.

## C. Set the secret and deploy

9. `cd apps/discord && npm ci && npx wrangler login` (the Cloudflare account that owns stalkchain.com).
10. `npx wrangler kv namespace create STALKCHAIN_KEYS`, then paste the printed `id` into `wrangler.toml`.
11. `openssl rand -base64 32 | npx wrangler secret put SETTINGS_ENCRYPTION_KEY`. If wrangler offers to create the Worker, accept.
12. `npm run deploy`. In the Cloudflare dashboard, open Workers & Pages > `stalkchain-discord` > Settings > Domains & Routes and add the custom domain `discord.stalkchain.com`. (For another host, replace it in `manifest.json` and `listing/listing.md`.)
13. Check that `curl https://discord.stalkchain.com/health` prints `ok` and https://discord.stalkchain.com/setup opens.

## D. Register the commands

14. In the portal, open **Bot** > **Reset Token** and copy the token. Leave all privileged intents off. Then run this, which keeps the token out of your shell history:
    ```sh
    read -rs DISCORD_BOT_TOKEN && export DISCORD_BOT_TOKEN && npm run configure; unset DISCORD_BOT_TOKEN
    ```
    It sets the description, tags, icon, install settings, both endpoint URLs and the slash commands. Discord tests the endpoints during this step, so a failure here usually means the public key or the deploy is wrong.
15. In the portal, check **Installation**: User Install and Guild Install are on, the scope is `applications.commands`, and Install Link is **Discord Provided Link**. Copy that link; it is your install link.
16. Install it in a private test server. Run `/stalkchain help`, `connect for:server`, then `token`, `wallet`, `trader`, `traders`, `smart-money`, `status` and `disconnect`. This is the first run against real Discord and a real key, and costs about 2,000 credits.

## E. Verify the app

17. In the portal, open **App Verification**. It should show: belongs to a team, clean language, Terms link, Privacy link, invite link, owner identity, and email plus 2FA for every team member.
18. As the team owner, complete the identity check. It runs through Stripe and needs a government ID.
19. When every item is green, submit with **Verify App**.

## F. Support server

20. Create a Discord server for StalkChain support, or use an existing one (I found no Discord link on stalkchain.com). In **Server Settings > Enable Community**, complete the setup: it asks for a rules channel and an updates channel.
21. Add a `#support` channel and a permanent invite link.

## G. Listing

These pages appear only after step 19 is approved.

22. **Discovery > Discovery Settings**: paste Summary, Application Description, Languages and External Links from `listing/listing.md`. Choose the support server from step 20 (it must be a Community server).
23. Upload `listing/screenshots/1` to `5` to the media carousel, in order. Replace them with real captures if you took some in step 16. Check the result with **Preview App Directory**.
24. **Discovery > Discovery Status**: when every item is green, click **Enable Discovery**. The listing can take up to 24 hours to appear.
25. Search for StalkChain at https://discord.com/application-directory. The listing URL is `https://discord.com/application-directory/APPLICATION_ID`.
