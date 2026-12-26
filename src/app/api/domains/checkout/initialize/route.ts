import { domainMaintenance, maintenanceMessage } from "@/lib/domains/maintenance";
import { NextResponse } from "next/server";
import { verifyCaller } from "@/lib/licensing/verify-auth";
import { assertProfitable, getDomainPricing } from "@/lib/domain-pricing";
import { areNewDomainPurchasesEnabled, canCallerPurchaseDomains, defaultDomainProvider } from "@/lib/domains/registry";
import { getTld, isCompleteRegistrant, isValidDomain, normalizeDomain, sanitizeRegistrant } from "@/types/domains";
import { saveDomainOrder } from "@/lib/domains/store";
import { generateId } from "@/lib/licensing/keys";

const secret = process.env.PAYSTACK_SECRET_KEY;
const origins = { "elite-broker": "https://premium-broker-platform.vercel.app", volterra: "https://tesla-blush-nine.vercel.app" } as const;

async function initialize(request: Request) {
  const caller = await verifyCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in to buy a domain." }, { status: 401 });
  if (!areNewDomainPurchasesEnabled() || !canCallerPurchaseDomains(caller)) return NextResponse.json({ error: "Domain purchases are not available yet. No payment was taken.", code: "DOMAIN_PURCHASES_DISABLED" }, { status: 503 });
  const body = await request.json().catch(() => ({}));
  const domain = normalizeDomain(String(body.domain ?? ""));
  if (domain !== String(body.domain).trim().toLowerCase() || !isValidDomain(domain)) return NextResponse.json({ error: "Enter a valid domain name." }, { status: 400 });
  const provider = defaultDomainProvider(); const availability = await provider.searchAvailability(domain);
  if (!availability.available) return NextResponse.json({ error: "That domain is no longer available." }, { status: 409 });
  if (availability.premium) return NextResponse.json({ error: "Premium domains require a separate confirmed quote." }, { status: 409 });
  const registrant = sanitizeRegistrant({ ...(body.registrant ?? {}), email: caller.email });
  if (!isCompleteRegistrant(registrant) || body.acceptRegistrarTerms !== true) return NextResponse.json({ error: "Complete the registrant details and accept the domain registration terms." }, { status: 400 });
  const templateId = body.templateId === "elite-broker" || body.templateId === "volterra" ? body.templateId as keyof typeof origins : undefined;
  const templateSiteId = /^[a-f0-9]{24}$/.test(String(body.templateSiteId ?? "")) ? String(body.templateSiteId) : undefined;
  const templateSiteUrl = templateId && templateSiteId ? `${origins[templateId]}/site/${templateSiteId}` : undefined;
  const pricing = await getDomainPricing(getTld(domain)); if (!pricing?.enabled) return NextResponse.json({ error: "This extension is not available for purchase." }, { status: 409 });
  if (!availability.providerPriceMinor || !availability.providerCurrency || body.expectedAmount !== pricing.registrationPriceMinor) {
    return NextResponse.json({ error: "Price unavailable or changed. Search again before paying." }, { status: 409 });
  }
  const quote = { domain, years: 1, amountMinor: availability.providerPriceMinor, currency: availability.providerCurrency, premium: false };
  assertProfitable(pricing, quote);
  const amountCents = pricing.registrationPriceMinor;
  const orderId = generateId("dorder");
  const reference = `${orderId}_${Date.now()}`;
  const now = new Date().toISOString();
  if (!secret) return NextResponse.json({ error: "Domain checkout is not configured." }, { status: 503 });
  await saveDomainOrder({ id: orderId, userId: caller.uid, domain, tld: getTld(domain), amountCents, currency: "NGN", paystackReference: reference, paymentStatus: "pending", registrationStatus: "payment_pending", registrarOrderId: null, provider: "domainnameapi", wholesaleAmountMinor: quote.amountMinor, wholesaleCurrency: quote.currency, premium: false, idempotencyKey: orderId, refundState: "not_required", registrant, registrarTermsAcceptedAt: now, templateId, templateSiteId, templateSiteUrl, createdAt: now, updatedAt: now });
  const callback = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/domains/success?reference=${encodeURIComponent(reference)}`;
  const response = await fetch("https://api.paystack.co/transaction/initialize", { method: "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" }, body: JSON.stringify({ email: caller.email, amount: amountCents, currency: "NGN", reference, callback_url: callback, metadata: { purpose: "domain_registration", orderId, userId: caller.uid, domain, templateId, templateSiteId } }) });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.data?.authorization_url) return NextResponse.json({ error: "Unable to start Paystack checkout." }, { status: 502 });
  return NextResponse.json({ demo: false, orderId, reference, amountCents, authorizationUrl: data.data.authorization_url });
}

export async function POST(request: Request) {
  if (domainMaintenance) {
    return NextResponse.json({ error: maintenanceMessage, code: "DOMAIN_MAINTENANCE" }, { status: 503 });
  }
  try { return await initialize(request); }
  catch {
    console.error("Domain checkout initialization failed");
    return NextResponse.json({ error: "Could not confirm checkout. Check your orders before trying again." }, { status: 503 });
  }
}
