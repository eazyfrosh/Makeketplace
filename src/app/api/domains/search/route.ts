import { domainMaintenance, maintenanceMessage } from "@/lib/domains/maintenance";
import { NextResponse } from "next/server";
import { verifyCaller } from "@/lib/licensing/verify-auth";
import { assertProfitable, getDomainPricing } from "@/lib/domain-pricing";
import { type DomainSearchResult, DomainProviderError, domainServiceUnavailableMessage } from "@/lib/domains/provider";
import { areNewDomainPurchasesEnabled, canCallerPurchaseDomains, defaultDomainProvider } from "@/lib/domains/registry";
import { parseSearch } from "@/lib/domains/search-input";
import { areDomainTransfersEnabled } from "@/lib/domains/registry";

const searches = new Map<string, Promise<DomainSearchResult>>();
const limits = new Map<string, { count: number; until: number }>();

export async function POST(request: Request) {
  if (domainMaintenance) {
    return NextResponse.json({ error: maintenanceMessage, code: "DOMAIN_MAINTENANCE" }, { status: 503 });
  }
  const caller = await verifyCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in to search for domains." }, { status: 401 });
  const body = await request.json().catch(() => null);
  const query = parseSearch(body?.domain, body?.tlds);
  if (!query) return NextResponse.json({ error: "Enter a valid domain name." }, { status: 400 });
  const { name, requested } = query;
  const now = Date.now();
  for (const [key, entry] of limits) if (entry.until <= now) limits.delete(key);
  const limit = limits.get(caller.uid) ?? { count: 0, until: now + 60000 };
  limit.count += requested.length;
  limits.set(caller.uid, limit);
  if (limit.count > 36) return NextResponse.json({ error: "Please wait a minute before searching again." }, { status: 429 });
  const provider = defaultDomainProvider();
  if (!provider.isConfigured()) return NextResponse.json({ results: [], configured: false, purchasesEnabled: false, message: domainServiceUnavailableMessage });
  const results = await Promise.all(requested.map(async tld => {
    const domain = name + tld;
    const base = { domain, tld, currency: "NGN", available: false, purchasable: false };
    try {
      const pending = searches.get(domain) ?? provider.searchAvailability(domain).finally(() => searches.delete(domain));
      searches.set(domain, pending);
      const found = await pending;
      const result = { ...base, available: found.available, premium: found.premium };
      if (!found.available) {
        if (!areDomainTransfersEnabled()) return result;
        const pricing = await getDomainPricing(tld).catch(() => null);
        if (pricing?.enabled && pricing.transferPriceMinor && pricing.transferPriceMinor > 0 && !found.premium)
          return { ...result, transferPriceCents: pricing.transferPriceMinor };
        return result;
      }
      if (found.premium || !found.providerPriceMinor || !found.providerCurrency) return result;
      try {
        const pricing = await getDomainPricing(tld);
        if (!pricing?.enabled) return result;
        assertProfitable(pricing, { domain, years: 1, amountMinor: found.providerPriceMinor, currency: found.providerCurrency });
        return { ...result, purchasable: true, priceCents: pricing.registrationPriceMinor, renewalPriceCents: pricing.renewalPriceMinor };
      } catch {
        console.warn("Domain pricing unavailable", { tld });
        return result;
      }
    } catch (error) {
      const code = error instanceof DomainProviderError ? error.code : "UNEXPECTED";
      if (code === "UNSUPPORTED_TLD") return { ...base, unsupported: true };
      if (code === "INVALID_DOMAIN") return { ...base, invalid: true };
      console.error("Domain search failed", { tld, code });
      return { ...base, lookupFailed: true };
    }
  }));
  return NextResponse.json({ results, configured: true, provider: provider.name, purchasesEnabled: areNewDomainPurchasesEnabled() && canCallerPurchaseDomains(caller) });
}
