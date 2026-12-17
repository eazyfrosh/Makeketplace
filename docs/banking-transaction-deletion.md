# Deleting a demo transaction receipt

In Banking Platform → Transactions → Edit, choose **Delete transaction** and confirm. The same control is available in EazyTool's admin transaction editor. Deletion removes the receipt/history entry from EazyTool and its corresponding NovaBank account. It leaves Current, Savings and Fixed Account balances unchanged, including the original amount and fee. Use Add/remove funds separately to adjust a demo balance. Downloaded PDFs cannot be recalled.

The self-service endpoint requires both the EazyTool owner and the active banking session; the support endpoint requires an administrator. Firestore atomically removes the receipt and retains a minimal ownership/account/source-ID tombstone. Repeated or concurrent deletes are idempotent. Later edits return 404. The legacy empty-starter repair excludes accounts with deleted receipts, so deleting the last receipt cannot reset a balance.

Synchronization sends per-account deletion identifiers over the existing secret-authenticated server connection. NovaBank validates the original ownership/account, removes the corresponding native or mirrored receipt atomically with reconciliation, and retains a tombstone to ignore stale incoming copies. Deleted native transactions are excluded from fresh imports. EazyTool requires explicit deletion acknowledgements before importing the returned ledger, and also checks its local tombstones during imports. Failed synchronization reports a pending warning after the EazyTool deletion has committed. Reopening/refreshing the Banking Platform retries synchronization without another balance change.

Deploy the NovaBank (`New-Banking`) receiver before the EazyTool (`Makeketplace`) sender. Both production deployments are required for removal on both sites. No new environment variables or database indexes are needed; the existing server-only `NOVABANK_SSO_SHARED_SECRET` remains in use. An older receiver cannot acknowledge deletions and must not be reported as synchronized.

Verification:

- EazyTool: `node --test tests/banking-transaction-edit.test.mjs tests/novabank-transfer-import.test.mjs tests/banking-funds.test.mjs tests/banking-starter-repair.test.mjs tests/novabank-note-sync.test.mjs tests/banking-profile-photo.test.mjs`
- NovaBank: `node --test tests/ledger-sync.test.mjs tests/linked-account-sync.test.mjs tests/receipt-note-sync.test.mjs tests/owned-sso.test.mjs tests/credential-sync.test.mjs`
- Build both applications. Start the EazyTool production build on localhost port 3112; run `node tests/banking-transaction-delete-ui.mjs` to check the actual confirmation dialog at mobile/desktop widths with intercepted writes. These checks do not delete live customer records.
