# Needs Antoine: StalkChain enrich for the Airtable Marketplace

Everything below needs your Airtable login or a decision. The code, tests, listing copy, icon and screenshots are ready in `apps/airtable/`.

1. **Airtable account with a developer token.** Sign in at https://airtable.com, then create a personal access token at https://airtable.com/create/tokens with the `block:manage` scope and access to the base you will use. Keep it out of the repo.

2. **Create the example base.** New base "StalkChain enrich demo", table "Token watchlist". Import `listing/example-base.csv` (Add or import > CSV). Leave the `Mint` field as single line text.

3. **Create the extension in that base.** In the base: Extensions > Add an extension > Build a custom extension. Name it "StalkChain enrich", choose "Start from scratch" (any template; we only need the ids). Airtable shows a command like `block init appXXXXXXXX/blkXXXXXXXX ...`. Copy the two ids and create the (git-ignored) file `apps/airtable/.block/remote.json`:
   ```json
   { "blockId": "blkXXXXXXXX", "baseId": "appXXXXXXXX" }
   ```

4. **Run it locally once.**
   ```sh
   cd apps/airtable && npm ci
   npm install -g @airtable/blocks-cli
   block set-api-key <token from step 1>
   block run
   ```
   In Airtable, click "Edit extension", paste `https://localhost:9000`, and walk through `listing/reviewer-instructions.md` with your own StalkChain key. Check that the browser console shows no CSP errors (Airtable's review checks this).

5. **Release to the demo base:** `block release`. Then create a read-only share invite link for the base (Share > Invite by link > Read only) for the reviewers.

6. **Reviewer StalkChain key.** Create a separate key at https://data.stalkchain.com/dashboard with a small credit balance (the reviewer flow in `listing/reviewer-instructions.md` uses about 5 x (250 + 250 + 500) + 250 = 5,250 credits per run; give it ~50,000). Paste it only into the submission form, never into the repo.

7. **Reviewer video.** Airtable asks for a walk-through video (setup to usage, each feature one by one). Record the `listing/reviewer-instructions.md` flow in the demo base. A short public demo video for the listing is optional.

8. **Submit.** From `apps/airtable`: `block submit`. It uploads the code and prints a link to the submission form. Fill it from `listing/listing.md`:
   - Name, icon (`listing/icon.png`), publisher "StalkChain", publisher icon (`listing/publisher-icon.png`)
   - Short and long description, screenshots (`listing/screenshots/*.png`, 1600x1000)
   - Support email support@stalkchain.com, support URL https://stalkchain.com, privacy https://data.stalkchain.com/privacy, terms https://data.stalkchain.com/terms
   - Reviewer instructions (`listing/reviewer-instructions.md`), reviewer key (step 6), walk-through video (step 7), base invite link (step 5)
   - External services table from `listing/listing.md`

9. **Review.** Airtable runs functionality, QA, security and design reviews (days to weeks) and replies by email to the address on your Airtable account. Answer by replying to the email you get after `block submit`. For fixes, change the code, then run `block submit` again (one submission at a time; resubmitting restarts the queue).

10. **Optional decision:** the screenshots show the extension next to a mock grid. If you prefer real Airtable screenshots, take them during step 4 (1600 px wide max, at least 300x500) and replace `listing/screenshots/`.
