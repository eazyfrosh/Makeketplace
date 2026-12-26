import { DomainProviderError, domainServiceUnavailableMessage, requireDomainProvider } from "@/lib/domains/provider";
import { assertProfitable, getDomainPricing } from "@/lib/domain-pricing";
import { defaultDomainProvider } from "@/lib/domains/registry";
import { claimDomainRegistration, getDomainForUser, getDomainOrder, getDomainOrderByReference, saveDomain, saveDomainOrder } from "@/lib/domains/store";
import { provisionEmailDomain } from "@/lib/email-domains/provisioning";
import { getResendApiKey } from "@/lib/email/config";
import { getTld, type DomainRecord, type Registrant } from "@/types/domains";

export async function registerPaidDomain(reference: string, userId: string, registrant: Registrant) {
  const order = await getDomainOrderByReference(reference);
  if (!order || order.userId !== userId) throw new Error("Domain order not found.");
  if (!["payment_pending", "payment_confirmed"].includes(order.registrationStatus) || !["paid", "pending", "confirmed"].includes(order.paymentStatus)) return order;
  if (await getDomainForUser(order.domain, userId)) return order;
  const now = new Date().toISOString();
  let provider;
  try { provider = requireDomainProvider(defaultDomainProvider()); }
  catch {
    const unavailable = { ...order, paymentStatus: "admin_review" as const, registrationStatus: "failed" as const, refundState: "admin_review" as const, errorMessage: domainServiceUnavailableMessage, updatedAt: now };
    await saveDomainOrder(unavailable);
    return unavailable;
  }
  if (!(await claimDomainRegistration(order.id, userId))) return await getDomainOrder(order.id) ?? order;
  const pending = { ...order, paymentStatus: "paid" as const, registrationStatus: "registration_pending" as const, updatedAt: now };
  let submitted = false;
  let completed: typeof order | undefined;
  try {
    const available = await provider.searchAvailability(order.domain);
    if (!available.available) throw new DomainProviderError("DOMAIN_UNAVAILABLE", "Domain became unavailable before registration.");
    if (available.premium) throw new DomainProviderError("PREMIUM_DOMAIN", "Premium domains require an explicit provider quote.");
    const pricing = await getDomainPricing(order.tld); if (!pricing?.enabled) throw new Error("Domain extension is not configured for sale.");
    if (!available.providerPriceMinor || !available.providerCurrency) throw new Error("No confirmed one-year quote.");
    const quote = { domain: order.domain, years: 1, amountMinor: available.providerPriceMinor, currency: available.providerCurrency, premium: false };
    assertProfitable({ ...pricing, registrationPriceMinor: order.amountCents }, quote);
    const buyer = await provider.ensureBuyerAccount({ userId, registrant });
    submitted = true;
    const response = await provider.registerDomain({ domain: order.domain, years: 1, registrant, buyer, idempotencyKey: order.idempotencyKey ?? order.id });
    if (!response.expiresAt || response.status.toLowerCase() !== "active") throw new Error("Registration needs review.");
    const expiry = response.expiresAt;
    const providerReference = response.providerReference ?? response.providerDomainId;
    const domain: DomainRecord = { id: `domain_${order.id}`, userId, domain: order.domain, tld: getTld(order.domain), registrar: "domainnameapi", registrarOrderId: providerReference, providerDomainId: response.providerDomainId, status: "active", registrationStatus: "registered", dnsStatus: "not_started", emailVerificationStatus: "not_started", registeredAt: response.registeredAt ?? now, expiresAt: expiry, autoRenew: false, renewalStatus: "manual", nameservers: await provider.getNameservers(response.providerDomainId).catch(() => []), customerPriceCents: order.amountCents, purchasePriceMinor: order.amountCents, paymentReference: reference, currency: "NGN", registrant, templateId: order.templateId, templateSiteId: order.templateSiteId, templateSiteUrl: order.templateSiteUrl, provisioningErrors: [], createdAt: now, updatedAt: now };
    await saveDomain(domain);
    const done = { ...pending, provider: "domainnameapi" as const, wholesaleAmountMinor: quote.amountMinor, wholesaleCurrency: quote.currency, premium: false, registrationStatus: "registered" as const, registrarOrderId: providerReference, providerDomainId: response.providerDomainId, refundState: "not_required" as const, updatedAt: new Date().toISOString() };
    await saveDomainOrder(done);
    completed = done;
    if (getResendApiKey()) {
      try { const emailDomain = await provisionEmailDomain(domain); await saveDomain({ ...domain, registrationStatus: "registered", dnsStatus: emailDomain.dnsConfiguredAt ? "configured" : "pending", emailVerificationStatus: emailDomain.status === "ready" ? "verified" : "pending", updatedAt: new Date().toISOString() }); }
      catch (error) { await saveDomain({ ...domain, dnsStatus: "failed", emailVerificationStatus: "failed", provisioningErrors: [{ code: "EMAIL_PROVISIONING_FAILED", message: error instanceof Error ? error.message : "Email setup failed.", occurredAt: new Date().toISOString() }], updatedAt: new Date().toISOString() }); }
    }
    return done;
  } catch (error) {
    if (completed) return completed;
    if (submitted || (error instanceof DomainProviderError && error.code === "PROVIDER_OUTCOME_UNKNOWN")) {
      const uncertain = { ...pending, provider: "domainnameapi" as const, registrationStatus: "needs_review" as const, reconciliationRequired: true, refundState: "admin_review" as const, paymentStatus: "admin_review" as const, errorMessage: "Provider outcome requires reconciliation.", updatedAt: new Date().toISOString() };
      await saveDomainOrder(uncertain); return uncertain;
    }
    const message = "Registration could not start. Payment requires review.";
    const failed = { ...pending, registrationStatus: "failed" as const, refundState: "admin_review" as const, paymentStatus: "admin_review" as const, errorMessage: message, updatedAt: new Date().toISOString() };
    await saveDomainOrder(failed);
    return failed;
  }
}
