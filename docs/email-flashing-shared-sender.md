# Email Flashing shared sender

Email Flashing sends all new test and delivery messages as **EazyTool <noreply@officalmail.org>**. The spelling `officalmail.org` is intentional and matches the supplied address. Customers do not buy a domain, configure DNS or create sender identities to use this service. Their subscription, design ownership, recipient consent, delivery history and unverified-status labels still apply.

## Production setup

1. In the Resend account used by EazyTool, add `officalmail.org` under Domains and publish the DNS records Resend supplies at that domain's DNS host. Wait for Resend to confirm verification. An existing mailbox alone does not authorize Resend to send from the domain. Do not replace existing inbox MX records with unrelated values.
2. Use `EAZYTOOL_RESEND_API_KEY` for a key authorized to send from this domain (`RESEND_API_KEY` remains a legacy fallback). A key restricted to a different domain will fail. Sending-only permission is sufficient for this flow: it does not create domains or change DNS.
3. Set `EMAIL_FLASH_FROM=noreply@officalmail.org` in Vercel. This is the default if unset; an explicitly empty/invalid value disables sending. It is server-only. The display name and Reply-To are fixed to EazyTool and the same address; users cannot impersonate another envelope sender through template fields or old sender IDs.
4. Optionally set `EMAIL_FLASH_HOURLY_LIMIT=50`. This is the aggregate hourly allowance for the shared sender. The existing per-user 10/hour limit also applies. Invalid limits fail closed.
5. Preserve `RESEND_WEBHOOK_SECRET` and the signed `/api/email-flash/webhook` endpoint. Bounces, complaints and suppression events now block that recipient across accounts sharing this sender, as well as for the original user. Old domain-specific delivery history remains supported.
6. Redeploy, use **Send test to my email**, then check the actual sender, recipient inbox and delivery history. Only send a real recipient message after their consent. Provider acceptance is not proof of inbox delivery.

The editor's configuration indicator checks the sender configuration and presence of the sending client; it is not a claim that Resend has verified the domain. Resend enforces domain authorization when sending. No verification is simulated, no email is sent during tests, and no customer domain or DNS is modified by this change. Other services retain their existing sender configuration.

## Reliability

Send records remain owner-scoped. The server ignores browser-supplied From and sender identity values. Stable request IDs use the existing unique send record plus provider idempotency key; concurrent requests cannot submit the same send twice. Replaying a failed send returns its failure, rather than reporting success. Provider failures are sanitized and shown in send history. Existing customer-owned domain records and provisioning APIs are retained for domain management, but Email Flashing no longer depends on them.
