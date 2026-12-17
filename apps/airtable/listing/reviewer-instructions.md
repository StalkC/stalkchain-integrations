# Reviewer instructions (paste into the submission form)

1. Open the example base (invite link in the submission form). The "Token watchlist" table has a `Mint` field with five public Solana token mints and one invalid value.
2. Add the StalkChain enrich extension. It opens on the setup screen.
3. Click **Add API key**, paste the reviewer key from the submission form, leave "This base, shared" selected and click **Check and save**. The extension calls `GET https://data.stalkchain.com/api/v1/me` and shows the key's balance. Click **Done**.
4. Table: Token watchlist. Field with addresses: Mint. The field holds: Token mints.
5. Tick **Price (USD)**, **Total holders**, **Organic score** and **Tracked traders holding**. Leave each target on "New field: ...".
6. Click **Estimate credits**. The extension shows 5 records to fill (the invalid row is reported as skipped), the number of API calls per tool and the credit estimate. Nothing has been written or charged yet.
7. Click **Run enrichment**. The extension creates the four fields, calls the API and fills the five records. The progress bar and counters update during the run.
8. Click **Estimate credits** again: all records are now skipped as already filled. Tick **Overwrite cells that already have a value** to refresh them.
9. Wallets: add a table with a field of Solana wallet addresses, switch "The field holds" to **Wallets** and pick PnL or portfolio outputs.
10. Settings gear (outside the extension frame) opens the API key screen. **This browser only** keeps the key in the browser's local storage instead of the base.

Permissions: read-only collaborators see why they cannot run (they cannot edit records). Editors without creator permission must map outputs to existing fields, since they cannot create fields.
