# Selecting a demo banking balance

In Banking Platform → Admin Setting → Demo funds, choose the account balance before adding or removing funds. Current, Savings and Fixed Account are available. Existing additional accounts remain individually selectable. Savings and fixed accounts are created at zero on the first successful adjustment; a failed withdrawal does not create one. These are simulation balances, separate from the EazyTool payment wallet.

The server resolves the owned banking profile from the authenticated session, validates the target and amount, and commits the balance and receipt in the same Firestore transaction. Concurrent adjustments re-read the balance. Frozen, closed, foreign and missing account IDs are rejected. No account selection defaults to the primary account for existing clients. Store reads continue to select the primary account after secondary accounts exist.

NovaBank receives each account's own balance and history. The primary account keeps protocol 2. Secondary accounts use protocol 3 with a server-generated `ledgerAccount` descriptor and require a matching `linkedAccountId` acknowledgment. NovaBank binds Savings/Fixed to the user's existing matching account when unbound; further accounts receive separate stable mappings. Original NovaBank transactions are reconciled back to their corresponding EazyTool account, retaining receipt edit provenance. A failed display sync returns a warning after the local adjustment has committed; refresh retries synchronization, not the adjustment.

Deploy the `New-Banking` (NovaBank) receiver changes before the `Makeketplace` (EazyTool) sender. No new environment variables are required; the existing server-only `NOVABANK_SSO_SHARED_SECRET` remains in use. An older receiver rejects secondary protocol 3 requests rather than writing secondary balances into Current Account. Do not replace that warning with a successful synchronization message.

Validation uses fictional profiles and mocked persistence/provider calls:

- EazyTool: `node --test tests/banking-funds.test.mjs tests/banking-bootstrap.test.mjs tests/banking-starter-repair.test.mjs tests/novabank-balance-sync.test.mjs tests/novabank-transfer-import.test.mjs tests/banking-profile-photo.test.mjs tests/banking-transaction-edit.test.mjs tests/novabank-note-sync.test.mjs`
- NovaBank: `node --test tests/linked-account-sync.test.mjs tests/ledger-sync.test.mjs tests/owned-sso.test.mjs tests/credential-sync.test.mjs tests/receipt-note-sync.test.mjs`
- Build both applications. Start EazyTool on localhost port 3112 and run `node tests/banking-funds-ui.mjs` for the real form with intercepted API writes.

After deployment, use a disposable demo banking profile to add and remove a small simulated amount in each balance, refresh, and confirm the corresponding NovaBank account and receipt. No real funds, customer records or payments are changed during development.
