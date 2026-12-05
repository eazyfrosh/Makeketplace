# EazyTool password recovery

The login page links to `/auth/forgot-password`. The form accepts the EazyTool account email and always returns a neutral confirmation for a valid request, whether or not that account exists. Firebase generates the one-time action code. EazyTool sends its own email through Resend, then handles the link at `/auth/reset-password`. Merely opening/scanning the email link verifies the code; it does not change the password. The user must enter and confirm a new password and submit the form.

Firebase's official `accounts:resetPassword` endpoint verifies and consumes the one-time code. Confirmation is performed on the server so login lockouts are cleared for the email actually confirmed by Firebase, and a password-changed notification is only scheduled after a confirmed successful reset. Neither email is triggered by a client-asserted target address after reset. The request email and password-changed email, as well as signup welcome messages, use `EazyTool <...@eazytool.app>` or an EazyTool subdomain sender. A third-party brand or `resend.dev` sender is rejected. No other service's sender settings are changed.

## Vercel and Resend

- Keep the existing `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, and `FIREBASE_ADMIN_PRIVATE_KEY` configuration. The Admin project must match `NEXT_PUBLIC_FIREBASE_PROJECT_ID`.
- Keep the existing `NEXT_PUBLIC_FIREBASE_API_KEY` and Firebase email/password authentication enabled.
- Set `EAZYTOOL_RESEND_API_KEY` to the Resend key authorized to send for the verified EazyTool domain (`RESEND_API_KEY` remains a legacy fallback).
- Set `EMAIL_FROM_EAZYTOOL=EazyTool <support@eazytool.app>` or your verified EazyTool-domain mailbox. Resend must verify that domain's DNS records. Receiving support replies at that mailbox requires a separately functioning inbox.
- Disable open/click tracking on the Resend sending domain for authentication mail. Resend configures tracking at domain level, not through invented per-message flags. If other mail requires tracking, use a dedicated verified EazyTool subdomain with tracking disabled and its sender in `EMAIL_FROM_EAZYTOOL`.
- `FIREBASE_AUTH_WEB_API_KEY` is optional. It defaults to the existing browser Web API key. If that key is HTTP-referrer restricted and rejects server-side calls, use a same-project server Web API key restricted to the Identity Toolkit API. Do not weaken the browser key or paste a service-account private key into this setting.

No Firebase email-template custom action URL is required for EazyTool's generated emails: the application wraps Firebase's documented one-time `oobCode` in its own branded handler link. The canonical link origin is fixed to `https://www.eazytool.app`; request host headers, client continue URLs, query API keys, or client email values cannot redirect a reset to another site.

## Security and operations

Recovery links carry the code in the URL fragment so it is excluded from HTTP request URLs. The handler removes both fragment and legacy query codes from the address bar immediately and keeps them in component memory only. Refreshing requires reopening the email. The recovery pages send `Referrer-Policy: no-referrer`, deny framing, and are excluded from indexing. GA4/TikTok script components are not mounted on these pages; already active tracking is disabled without changing saved cookie choices.

Email request work runs with Next.js `after`, which Vercel keeps alive after sending the neutral response, preventing account lookup timing from becoming an existence signal. The route has a 60-second execution budget. Resend and Firebase REST requests have 12-second timeouts and no automatic retries. A timeout during password confirmation is reported as uncertain; the UI directs the user to try signing in with the new password before requesting another reset. Once Firebase confirms a change, notification failures do not turn it into a failed reset.

The Firestore `authPasswordResetLimits` collection is server-only. Identities/codes/IPs are hashed into document IDs, not stored in plaintext. Requests have a 60-second email cooldown, 3-per-email/hour and 10-per-IP/hour quotas. Code checks/confirmation have 12-per-code and 30-per-IP limits per 15 minutes. Vercel's trusted forwarded IP is used only when `VERCEL=1`; other hosts use a shared bucket. Enable Firestore TTL on the `expiresAt` field for optional automatic cleanup of these short-lived counters. No existing customer records are deleted.

Reset codes, new passwords, email HTML, and provider errors are never logged or stored in the application's demo email log. Firebase receives the code/new password only over HTTPS. Sensitive responses are not cached. Firebase action codes enforce expiry and single use. New passwords must be 8–128 characters and also satisfy the Firebase project's password policy. This resets EazyTool authentication; separate Banking Platform login credentials are not rewritten.

Before live verification, deploy with the configured sender and test with an owner-controlled test account: request a reset, check From/DKIM/SPF and the branded email, open the link, set a new password, confirm the old password no longer signs in, and confirm the new one works even after a previous login lockout. Check the password-changed notice. Reusing/expiring a link must fail. Confirm the recovery pages make no GA/TikTok calls and that the code disappears from the browser address bar. No real customer resets or emails are sent during development tests.

Official references: [Firebase action links](https://firebase.google.com/docs/auth/admin/email-action-links), [Firebase REST password reset](https://firebase.google.com/docs/reference/rest/auth#section-confirm-password-reset), [Next.js after](https://nextjs.org/docs/app/api-reference/functions/after), [Resend email API](https://resend.com/docs/api-reference/emails/send-email), [Vercel forwarded headers](https://vercel.com/docs/headers/request-headers).
