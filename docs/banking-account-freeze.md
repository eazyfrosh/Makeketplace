# Banking account freeze synchronization

EazyTool previously changed only its own primary banking account record. The connector did not carry account status, and NovaBank's outgoing payment actions did not check that status. The customer/admin UI consequently reported success while NovaBank could still accept a transfer.

Customer and admin status actions now patch status atomically with an increasing revision and immediately call the authenticated connector. NovaBank applies newer revisions to the linked account and primary profile, acknowledges the exact status/revision, and leaves balances and receipts unchanged. An older or repeated active handoff cannot erase a newer freeze or a subsequent NovaBank-admin freeze. Untouched legacy active accounts send no status; legacy frozen/closed accounts send revision zero and are repaired on the next EazyTool banking refresh. Other banking profiles, even with the same email, remain isolated by their server-resolved identity.

NovaBank reads both the selected account status and the linked profile freeze inside the same Firestore transaction as an outgoing debit. This covers existing signed-in sessions and Current, Savings and Fixed balances across transfers, bills, savings funding, investment purchases, loan repayments, currency conversions and administrator transfers. A frozen linked profile shows a live dashboard notice. EazyTool's own outgoing transfer now also checks status and commits its balance/receipt together, avoiding a stale full-account write undoing a freeze.

Status responses distinguish a local save from confirmed NovaBank synchronization. Connector failure shows a warning, never a claim that NovaBank was frozen. Refreshing retries synchronization. No automatic bulk account changes are made on deployment.

Deploy NovaBank first, then EazyTool. Existing connector authentication and environment variables remain unchanged. Tests use fictional records/mocked Firestore and never freeze customer accounts or make real transfers. Validation includes status ordering/replay, existing-session payment rejection, unfreeze recovery, ownership, legacy repair, acknowledgement failures and ledger preservation.
