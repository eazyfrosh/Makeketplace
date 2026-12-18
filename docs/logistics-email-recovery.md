# Shipment email recovery

The Logistics Platform email card previously waited indefinitely for authentication, POST responses, or its catch-path history refresh. A hung history check could therefore leave “Checking…” disabled even after the send request failed. Retries also rendered the shipment/template again; a changed body or sender no longer matched the original fingerprint, leaving a pending request unrecoverable through that form.

Email POST calls now have a 20-second browser deadline, including authentication and body parsing; history calls have an 8-second deadline. The Resend REST request and body read use a 12-second abort signal. The shipment route has a 30-second Vercel duration limit. The UI releases its busy state after bounded recovery, preserves an unresolved request in per-user/per-shipment session storage, and locks its original recipient/message until resolved. Session drafts clear on terminal confirmation. No request credentials are stored with the draft.

New claims atomically save the notification, rate-limit entry, and immutable original delivery payload in separate private Firestore collections. The payload includes the original From address, recipient, subject, HTML/plain text, and inline logo attachment metadata. History responses never include that payload. Existing unmatched Firestore rules already deny browser access; an explicit deny rule documents the new collection.

Status checks reuse the original provider key and saved message, even after a shipment, tracking event, sender setting, or template changes. Payload fingerprints use a stable schema order so Firestore map-key ordering cannot break recovery. A 30-second retry lease prevents concurrent replays. Accepted records cannot regress to pending/failed, and a positively confirmed provider message ID remains “accepted” in the response even if saving history fails.

The authenticated owner/admin endpoint accepts either the original send body or `{ requestId, reconcile: true }`. The latter can recover a recorded request without depending on the current event/form. History refresh resolves terminal requests without POSTing another message. Known rejections and sending-limit failures show sanitized actionable errors. An HTTP rejection before any send reports `notStarted`, so the form does not falsely classify validation/configuration/rate-limit failures as uncertain sends.

Resend's [idempotency guidance](https://resend.com/docs/dashboard/emails/idempotency-keys) requires the same payload and retains keys for 24 hours. Recovery stops at 23 hours as a safety margin. Older pending requests without a recoverable identical payload show **support review required**, rather than spinning or creating a fresh key. Support must check the corresponding Resend logs before marking such a request failed or authorizing another send. This change does not blindly resend historical messages.

Provider setup still requires `EAZYTOOL_RESEND_API_KEY` (with `RESEND_API_KEY` as the existing fallback), and a verified `LOGISTICS_EMAIL_FROM` sender, such as the already chosen TrackNova sender. No new environment variables are introduced. A namespaced key takes precedence over the fallback. Sender/API permission or quota problems must be corrected in Resend/Vercel when indicated by a confirmed failure; code cannot activate an unverified sender. Provider diagnostics and secrets are never returned to customers.

Validation:

- `node --test tests/logistics-email-recovery.test.mjs tests/logistics-public-email.test.mjs tests/logistics-email.test.mjs tests/password-reset.test.mjs tests/email-flashing-shared-sender.test.mjs`
- Start EazyTool locally on port 3112 and run `node tests/logistics-email-recovery-ui.mjs`. The actual UI is checked at 390px and 1440px with intercepted API calls and fictional recipients. Tests cover definite rejection, uncertain responses, failed history reads, reload/recipient edits, original-key recovery, support-review states, and read-only history reconciliation.
- Lint the changed files, type-check, and run `npm run build`.

Development checks use mocks only and send no real email. Live provider acceptance and inbox delivery are distinct; verify a controlled send after deployment with an explicitly authorized recipient. “Accepted for delivery” must never be represented as confirmed inbox receipt.
