import { domainMaintenance, maintenanceMessage } from "@/lib/domains/maintenance";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { verifyCaller } from "@/lib/licensing/verify-auth";
import { assertProfitable, getDomainPricing } from "@/lib/domain-pricing";
import { areNewDomainPurchasesEnabled, canCallerPurchaseDomains, defaultDomainProvider } from "@/lib/domains/registry";
import { getTld, isCompleteRegistrant, isValidDomain, normalizeDomain, sanitizeRegistrant } from "@/types/domains";
import { createPaidWalletOrder, getDomainForUser, getDomainOrderByReference, saveDomainOrder } from "@/lib/domains/store";
import { registerPaidDomain } from "@/lib/domains/service";
import { listWalletTransactions, refundTransaction } from "@/lib/wallet/store";
import { purchaseWithWallet } from "@/lib/wallet/service";

const origins = { "elite-broker": "https://premium-broker-platform.vercel.app", volterra: "https://tesla-blush-nine.vercel.app" } as const;

async function recoverOrphanedDomainDebit(userId: string, domain: string) {
  if (await getDomainForUser(domain, userId)) return;
  // Keep this query on the existing userId + createdAt index. Filtering by
  // type/status in Firestore would require another composite index and could
  // prevent checkout before any financial work begins.
  const { transactions } = await listWalletTransactions(userId, { limit: 50 });
  const cutoff = Date.now() - 24 * 60 * 60 * 1_000;
  for (const transaction of transactions) {
    if (transaction.type !== "purchase" || transaction.status !== "completed" || transaction.serviceType !== "domain" || transaction.serviceId !== domain || new Date(transaction.createdAt).getTime() > Date.now() - 600000 || new Date(transaction.createdAt).getTime() < cutoff) continue;
    if (await getDomainOrderByReference(transaction.reference)) continue;
    await refundTransaction({ transactionId: transaction.id, actorUserId: "system", reason: "Automatic recovery for a domain debit whose order was not created.", type: "reversal" });
  }
}

async function handlePost(request: Request) {
  const caller = await verifyCaller(request); if (!caller) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!areNewDomainPurchasesEnabled() || !canCallerPurchaseDomains(caller)) return NextResponse.json({ error: "Domain purchases are not available yet. Your wallet was not charged.", code: "DOMAIN_PURCHASES_DISABLED" }, { status: 503 });
  const body = await request.json().catch(() => ({})); const domain = normalizeDomain(String(body.domain ?? ""));
  if (domain !== String(body.domain).trim().toLowerCase() || !isValidDomain(domain)) return NextResponse.json({ error: "Enter a valid domain name." }, { status: 400 });
  await recoverOrphanedDomainDebit(caller.uid, domain);
  const provider = defaultDomainProvider(); const availability = await provider.searchAvailability(domain);
  if (!availability.available) return NextResponse.json({ error: "That domain is no longer available." }, { status: 409 });
  if (availability.premium) return NextResponse.json({ error: "Premium domains require a separate confirmed quote." }, { status: 409 });
  const registrant = sanitizeRegistrant({ ...(body.registrant ?? {}), email: caller.email });
  if (!isCompleteRegistrant(registrant) || body.acceptRegistrarTerms !== true) return NextResponse.json({ error: "Complete the registrant details and accept the domain registration terms." }, { status: 400 });
  const suppliedKey = String(body.idempotencyKey ?? ""); const idempotencyKey = /^[a-zA-Z0-9_-]{12,100}$/.test(suppliedKey) ? suppliedKey : crypto.randomBytes(12).toString("hex");
  const reference = "EZT-DOM-" + crypto.createHash("sha256").update(JSON.stringify([caller.uid, domain, idempotencyKey])).digest("hex");
  const previous = await getDomainOrderByReference(reference);
  if (previous) return NextResponse.json({ error: "This order was already received. Check your domain dashboard before paying again." }, { status: 409 });
   const pricing = await getDomainPricing(getTld(domain)); if (!pricing?.enabled) return NextResponse.json({ error: "This extension is not available for purchase." }, { status: 409 });
  if (!availability.providerPriceMinor || !availability.providerCurrency || body.expectedAmount !== pricing.registrationPriceMinor) {
    return NextResponse.json({ error: "Price unavailable or changed. Search again before paying." }, { status: 409 });
  }
  const quote = { domain, years: 1, amountMinor: availability.providerPriceMinor, currency: availability.providerCurrency, premium: false };
  assertProfitable(pricing, quote);
  const amountMinor = pricing.registrationPriceMinor;
  const templateId = body.templateId === "elite-broker" || body.templateId === "volterra" ? body.templateId as keyof typeof origins : undefined;
  const templateSiteId = /^[a-f0-9]{24}$/.test(String(body.templateSiteId ?? "")) ? String(body.templateSiteId) : undefined; const now = new Date().toISOString();
  let saved = false;
  let debit: Awaited<ReturnType<typeof purchaseWithWallet>> | null = null;
  try {
    debit = await purchaseWithWallet({ userId: caller.uid, authoritativeAmountMinor: amountMinor, reference, description: `Domain registration: ${domain}`, serviceType: "domain", serviceId: domain, metadata: { domain } });
    if (debit.userId !== caller.uid || debit.status !== "completed" || debit.amountMinor !== amountMinor || debit.serviceId !== domain) {
      return NextResponse.json({ error: "This payment needs review. Check your wallet." }, { status: 409 });
    }
    const created = await createPaidWalletOrder({ id: `wallet_${reference}`, userId: caller.uid, domain, tld: getTld(domain), amountCents: amountMinor, currency: "NGN", paystackReference: reference, paymentStatus: "paid", registrationStatus: "payment_confirmed", registrarOrderId: null, provider: "domainnameapi", wholesaleAmountMinor: quote.amountMinor, wholesaleCurrency: quote.currency, premium: false, idempotencyKey, refundState: "not_required", registrant, registrarTermsAcceptedAt: now, templateId, templateSiteId, templateSiteUrl: templateId && templateSiteId ? `${origins[templateId]}/site/${templateSiteId}` : undefined, createdAt: now, updatedAt: now });
    if (!created) return NextResponse.json({ error: "This payment was already received. Check your domain orders." }, { status: 202 });
    saved = true;
    const order = await registerPaidDomain(reference, caller.uid, registrant);
    if (["needs_review", "registration_pending"].includes(order.registrationStatus)) return NextResponse.json({ error: "Registration is pending provider reconciliation. Your order has not been retried or refunded yet.", order }, { status: 202 });
    if (!["registered", "email_verification_pending", "email_ready"].includes(order.registrationStatus)) { await refundTransaction({ transactionId: debit.id, actorUserId: "system", reason: `Domain registration failed: ${order.errorMessage ?? "provider did not complete the order"}`, type: "reversal" }); await saveDomainOrder({ ...order, paymentStatus: "refunded", refundState: "completed", updatedAt: new Date().toISOString() }); return NextResponse.json({ error: "Registration did not complete. Your wallet debit was automatically reversed.", order }, { status: 502 }); }
    return NextResponse.json({ order, transaction: debit });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Wallet purchase failed.";
    if (saved) return NextResponse.json({ error: "Payment received. Check your order before trying again." }, { status: 202 });
    if (debit) {
      // A lost Firestore acknowledgement does not prove the order was never created.
      console.error("Domain wallet order needs reconciliation");
      return NextResponse.json({ error: "Payment received. Please contact support before retrying." }, { status: 202 });
    }
    console.error("Domain wallet checkout failed");
    return NextResponse.json({ error: message === "INSUFFICIENT_BALANCE" ? "Insufficient wallet balance. Add funds to continue." : "Check your wallet and orders before retrying." }, { status: message === "INSUFFICIENT_BALANCE" ? 402 : 400 });
  }
}

export async function POST(request: Request) {
  if (domainMaintenance) {
    return NextResponse.json({ error: maintenanceMessage, code: "DOMAIN_MAINTENANCE" }, { status: 503 });
  }
  try {
    return await handlePost(request);
  } catch (error) {
    console.error("[domains/wallet] Unhandled checkout failure", {
      type: error instanceof Error ? error.name : "unknown",
    });
    return NextResponse.json(
      { error: "We could not complete the domain purchase. Check your wallet before retrying." },
      { status: 500 },
    );
  }
}
