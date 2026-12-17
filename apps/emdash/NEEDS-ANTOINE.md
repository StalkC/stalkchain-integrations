# Needs Antoine: EmDash plugin "StalkChain token card"

Everything below needs your own Atmosphere (AT Protocol) account or a browser sign-in, so the agent stopped before it. Run commands from `apps/emdash` after this PR is merged (or on the `apps/emdash` branch).

1. **Pick the publisher account.** Use an existing Bluesky / Atmosphere account, or create one at https://bsky.app (sign-up, email and possibly CAPTCHA are yours to do). Recommended: give it the domain handle `stalkchain.com` so the registry shows `@stalkchain.com/stalkchain-token-card`: in Bluesky, Settings → Account → Handle → "I have my own domain", then add the DNS TXT record it shows (`_atproto.stalkchain.com` → `did=did:plc:...`) in Cloudflare (`cf` CLI or dashboard). Today `stalkchain.com` does not resolve as a handle (checked 2026-12-17).

2. **Log in the plugin CLI** (opens an atproto OAuth page in your browser; approve it):
   ```sh
   cd apps/emdash && npm ci
   npx emdash-plugin login stalkchain.com      # or your-handle.bsky.social
   npx emdash-plugin whoami                     # prints the DID
   ```

3. **Set the real publisher DID.** Replace the placeholder `"publisher": "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa"` in `emdash-plugin.jsonc` with the DID from step 2, then run `npm test` (must stay green) and commit that one-line change.

4. **Publish the first release** (uploads the bundle, icon and screenshots to your PDS and creates the registry records):
   ```sh
   npx emdash-plugin publish
   npx emdash-plugin info stalkchain.com stalkchain-token-card --version 0.1.0 --watch
   ```
   The `info --watch` command shows the registry's verification/moderation checks until the listing is approved. The plugin page will be at https://emdashcms.com/plugins (search "StalkChain").

5. **Optional, later releases from GitHub instead of your laptop:** `npx emdash-plugin release setup` writes `.github/workflows/emdash-release.yml` at the repo root (a root CI change, so it goes in its own PR), then approve the repository connection in the release dashboard on first run and push tags like `stalkchain-token-card@0.1.1`.

6. **Smoke test on a real EmDash site** (the agent only ran EmDash's sandbox test host): install the plugin, paste a real `sc_...` key in settings, add one token card (costs ~500 credits) and one trader card (~1,000), add `snippets/stalkchain-cards.js` to the theme, and check a post shows the card. Optional: replace `listing/screenshots/*.png` with real admin/site captures before step 4.

Nothing here creates a shared StalkChain key: every site uses its own key from https://data.stalkchain.com/dashboard.
