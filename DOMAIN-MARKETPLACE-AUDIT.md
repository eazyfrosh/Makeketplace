# Domain marketplace audit

## Release decision

Hold live purchases until the connector, reseller pricing and registration flow pass independent checks. No payment, registration, renewal, DNS change or deployment was made during the audit.

## Evidence

The production search returned HTTP 200 with unverified results. Vercel showed zero nested logs on the observed search request. The route caught every exception and returned the same per-extension message. Prices were local even on failed lookups. The deployed project was makeketplace. Its production variable names exist, but their values are hidden.

The connector hostname documented in .env.example and nginx.conf resolves to 159.89.80.164. Node failed TLS 1.2 and 1.3 with ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR. Windows curl also failed the handshake. The www site completed both versions. This is a reproducible transport blocker for that hostname. Only the Droplet logs and confirmation of the configured URL can establish whether this caused the specific production request. No evidence establishes an invalid reseller key.

## Changes and outstanding work

- The authenticated POST /api/domains/search now validates labels and checks a typed extension exactly, including .ng and .com.ng. A bare name compares nine extensions. It limits batch size, coalesces in-flight lookups and throttles per user within one instance. Multiple instances still need a shared quota. The form preserves the typed name, supports retry and hides payment actions for unchecked domains.
- The provider now distinguishes unavailable, unsupported, invalid and unknown. It requires matching names and explicit successful results. Transient lookup errors get one delayed retry. A missing, premium, document-dependent or nonannual quote blocks checkout. No chargeable API call is automatically repeated. The connector timeout now exceeds the upstream timeout. Transport diagnostics omit payloads. Connector Python logging changes require separate Droplet installation.
- Admin checks now exercise both lookup and account access. The Firestore domainPricing collection retains configured retail amounts. Fixed and percentage minimum margins are additive after payment fees. No automatic catalogue import was added. Renewal and transfer amounts are admin settings, not verified live quotes. Disabled extensions remain search-only. The current UI prices superseded the old fixed-price test assumptions. Updated those tests and the wallet source assertion. No default retail prices were changed.
- Wallet and Paystack checkout recheck the displayed price against the server value. Verified callbacks check the reference, metadata and amount. Registration rechecks availability and the paid price against cost. The domainOrders transaction excludes pending registrations, review and failed states from replay. A repeated wallet reference cannot overwrite an order. Uncertain submissions require review. Only an active response with an identifier and registry expiry is accepted. No invented expiry. Known pre-submission wallet failures can reverse. Paystack refunds, lost acknowledgements and uncertain writes need operator review. Before retrying, match the original ledger entry and check registry ownership and expiry. Never resubmit a paid write on timeout alone. Separate attempts with different references still need a cross-order reservation.
- Customer dashboard shows recent orders, expiry reminders, saved nameservers and an owner-only DNS read action. Domain records still use the domains collection. DNS editing, nameserver changes, customer renewals, automatic wallet debits, scheduled notifications, admin reconciliation and retry controls remain incomplete. Renewal response checks now require a later expiry. The connector lacks a renewal preflight and nameserver change mapping. No live renewal feature should be advertised. The existing registrant phone formatter assumes country code 1 outside Nigeria and needs international validation before wider rollout.


## Verification and recovery

1. Confirm RESELLERCLUB_CONNECTOR_URL is https://connector.eazytool.app and RESELLERCLUB_CONNECTOR_SECRET matches the server secret (at least 32 characters). On the Droplet check the port 443 listener, SNI host, Nginx configuration, certificate chain, renewal logs and connector service. Restore trusted HTTPS before using credentials. Confirm that a request without a signature is rejected by the connector after TLS negotiation.
2. Confirm DOMAINNAMEAPI_ENVIRONMENT=production and DOMAINNAMEAPI_BASE_URL=https://api.domainresellerapi.com/api/v1 in production. Check DOMAINNAMEAPI_RESELLER_ID and DOMAINNAMEAPI_API_KEY as a pair for that environment, allowlist the actual connector egress IP, and verify DOMAINNAMEAPI_DEFAULT_NAMESERVERS. Keep OT&E credentials separate. Check DOMAIN_USD_NGN_RATE_MINOR in kobo per USD, DOMAIN_PAYMENT_FEE_BPS and DOMAIN_PAYMENT_FIXED_FEE_MINOR. Review each extension’s first year and renewal amounts. Verify durable Firebase admin storage and Paystack test keys, callback and webhook before launch.
3. Keep DOMAIN_PURCHASES_ENABLED and DOMAINNAMEAPI_LIVE_OPERATIONS_ENABLED gated. DOMAIN_PURCHASE_TEST_MODE restricts purchases to admins and does not create a sandbox. Keep DOMAIN_RENEWALS_ENABLED and DOMAIN_TRANSFERS_ENABLED off until supported end to end. Use separate OT&E and Paystack test credentials in a nonproduction project. The production gates intentionally block live checkout in test mode, so end-to-end sandbox testing still needs a separate isolated harness.
4. Test the admin connection, then hijii.com, hijii.org, example.com and an unsupported extension. Compare directly to the reseller panel. Repeat after deployment. Validate signed payment callbacks, registration, duplicates, DNS readback, expiry and refunds in an isolated environment. No live provider success was verified. Automated tests are fixtures.

## Documentation and endpoints

Compared the request contracts for POST /api/v1/domains/search, POST /api/v1/domains/register-with-contacts and POST /api/v1/domains/renew. The observed production request was to EazyTool /api/domains/search. The connector /v1/domainnameapi could not complete TLS. Payment and registrar endpoints were not verified live.

- [Integration](https://www.domainnameapi.com/api-integration)
- [REST authentication](https://www.domainnameapi.com/docs/)
- [Availability](https://www.domainnameapi.com/docs/domains/availability/)
- [Registration](https://www.domainnameapi.com/docs/domains/register/)
- [Renewal](https://www.domainnameapi.com/docs/domains/renew/)

## Files changed
- scripts/resellerclub-connector/connector.py
- src/app/admin/domains/page.tsx
- src/app/api/domains/admin/route.ts
- src/app/api/domains/checkout/initialize/route.ts
- src/app/api/domains/checkout/verify/route.ts
- src/app/api/domains/checkout/wallet/route.ts
- src/app/api/domains/manage/route.ts
- src/app/api/domains/mine/route.ts
- src/app/api/domains/search/route.ts
- src/app/api/paystack/webhook/route.ts
- src/app/dashboard/domains/[domain]/page.tsx
- src/app/dashboard/domains/page.tsx
- src/app/domains/page.tsx
- src/lib/domain-pricing.ts
- src/lib/domains/connector-client.ts
- src/lib/domains/domainnameapi-provider.ts
- src/lib/domains/provider.ts
- src/lib/domains/registry.ts
- src/lib/domains/service.ts
- src/lib/domains/store.ts
- src/types/domains.ts
- tests/domain-pricing.test.mjs
- tests/wallet-ledger.test.mjs
- src/lib/domains/search-input.ts
- tests/domain-market.test.mjs
- tests/domain-fixtures.mjs
