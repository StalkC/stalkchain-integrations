# Needs Antoine: StalkChain for Asana

Only you can do these (they need your Asana and Cloudflare sign-ins).

1. **Create the Asana app.** Go to https://app.asana.com/0/my-apps > Create new app. Name `StalkChain`, upload `listing/icon-512.png`. Ideally do this in a developer sandbox first: https://developers.asana.com/docs/developer-sandbox
2. **OAuth tab.** Copy the Client ID and Client secret. Add redirect URL `https://<APP_ORIGIN>/oauth/callback`. If the console asks for permission scopes, enable: tasks read, tasks write (subtasks), stories write (comments), attachments write, users read.
3. **Cloudflare.** In `apps/asana`:
   - `npx wrangler login`
   - `npx wrangler kv namespace create STORE` and paste the id into `wrangler.toml`
   - `npx wrangler secret put ASANA_CLIENT_ID` and `npx wrangler secret put ASANA_CLIENT_SECRET` (values from step 2)
   - `openssl rand -base64 32 | npx wrangler secret put ENCRYPTION_KEY`
   - `npx wrangler deploy`; note the URL. If it is not `https://stalkchain-asana.stalkchain.workers.dev`, set `APP_ORIGIN` in `wrangler.toml` (or add a custom domain such as `asana.stalkchain.com` in the Cloudflare dashboard) and deploy again. Check `https://<APP_ORIGIN>/health` returns `{"ok":true}`.
4. **App components tab.** Enter the URLs from `listing/app-components.json` (replace the origin if it changed): Authentication URL, widget metadata URL and match pattern, lookup attach + typeahead URLs, modal form URL, entry point text, and the two rule actions (display name, run action URL, form metadata URL).
5. **Test install.** Open https://app.asana.com/-/install_platform_ui_app?app_id=<CLIENT_ID>, add the app to a test project, sign in, paste your StalkChain key from https://data.stalkchain.com/dashboard. Then: attach `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` and `@<a tracked handle>` to tasks and check the widgets; create a rule with each action and trigger it; deny once in the OAuth screen to check the error. Note: real widget views and rule runs spend your StalkChain credits.
6. **Field check.** The widget reads tool payloads by field name (`src/research.ts`). Tests use mocked payloads, so on the first live widget confirm price, holders, tracked traders and safety all show; if one is missing, send me one raw tool response and I will map it.
7. **Screencast.** Record a 1-2 minute video of steps 5 (install, widget, rule) for the submission form.
8. **Submit for review.** Developer console > Submit for review. Paste copy from `listing/listing.md`, upload `listing/screenshots/*.png`, set support `https://stalkchain.com` (support@stalkchain.com), privacy `https://data.stalkchain.com/privacy`, terms `https://data.stalkchain.com/terms`, add the screencast link. The app cannot be edited after submitting.
9. **Review.** Asana replies by email, usually within a week; app components get an extra security and QA review (checklist: https://developers.asana.com/docs/app-component-approval-checklist). Forward any feedback to me.
