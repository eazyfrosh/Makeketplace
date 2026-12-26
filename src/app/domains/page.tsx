"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Globe2, Loader2, Search, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { domainMaintenance, maintenanceMessage } from "@/lib/domains/maintenance";
import { Button } from "@/components/ui/button";
import { HelpCallout } from "@/components/ui/help-callout";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/auth-context";
import { getAuthHeaders } from "@/lib/licensing/client-auth";
import { userFacingError } from "@/lib/user-error";
import { trackDomainPurchase } from "@/lib/analytics/ga4";
import { domainPriceNaira, COMMON_TLDS, type DomainAvailability } from "@/types/domains";

const ownerFields = [
  ["name", "Full legal name", "Ada Okafor"], ["phone", "Phone number", "+234 800 000 0000"],
  ["organization", "Business name (optional)", "Your Business Ltd"], ["address", "Street address", "12 Example Street"],
  ["city", "City", "Lagos"], ["state", "State", "Lagos"], ["country", "Country code", "NG"], ["postalCode", "Postal code", "100001"],
] as const;

type PurchaseMethod = "paystack" | "wallet";
type SelectedPurchase = {
  domain: string;
  method: PurchaseMethod;
  priceCents?: number;
  renewalPriceCents?: number;
};

export default function DomainsPage() {
  if (!domainMaintenance) return <DomainMarketplace />;
  return (
    <section aria-labelledby="maintenance-heading" className="mx-auto max-w-2xl px-4 py-12 sm:py-24">
      <div className="surface-card rounded-3xl border p-6 text-center sm:p-12">
        <div className="relative mx-auto mb-6 grid size-16 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Globe2 aria-hidden="true" className="size-9" />
          <span className="absolute -right-1 -top-1 size-4 rounded-full border-2 border-background bg-amber-400" />
        </div>
        <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Under maintenance</p>
        <h1 id="maintenance-heading" className="mt-2 text-3xl font-semibold tracking-tight">Domain Marketplace</h1>
        <p className="mt-4 text-pretty leading-7 text-muted-foreground">{maintenanceMessage} You can still view your existing domains in your dashboard.</p>
        <p className="mt-3 text-sm text-muted-foreground">Thank you for your patience.</p>
        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <Button asChild><Link href="/dashboard/domains">View my domains</Link></Button>
          <Button asChild variant="outline"><Link href="/services">Explore other services</Link></Button>
        </div>
      </div>
    </section>
  );
}

function DomainMarketplace() {
  const { user } = useAuth();
  const [templateId, setTemplateId] = React.useState<string | null>(null);
  const [templateSiteId, setTemplateSiteId] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<DomainAvailability[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [purchasesEnabled, setPurchasesEnabled] = React.useState(false);
  const [selectedPurchase, setSelectedPurchase] = React.useState<SelectedPurchase | null>(null);
  const [registrant, setRegistrant] = React.useState({ name: "", phone: "", organization: "", address: "", city: "", state: "", country: "NG", postalCode: "" });
  const [acceptRegistrarTerms, setAcceptRegistrarTerms] = React.useState(false);
  const ownerDetailsRef = React.useRef<HTMLElement>(null);
  const ownerDetailsHeadingRef = React.useRef<HTMLHeadingElement>(null);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setTemplateId(params.get("template"));
    setTemplateSiteId(params.get("site"));
  }, []);

  const linking = (templateId === "elite-broker" || templateId === "volterra") && Boolean(templateSiteId);
  const registrantReady = Boolean(registrant.name && registrant.phone && registrant.address && registrant.city && registrant.state && registrant.country && registrant.postalCode && acceptRegistrarTerms);

  function updateQuery(value: string) {
    setQuery(value);
    setResults([]);
    setSelectedPurchase(null);
    setMessage("");
  }

  async function search(event: React.FormEvent, retry?: string) {
    event.preventDefault();
    if (!user) return setMessage("Sign in first, then return here to search for your domain.");
    if (!query.trim()) return setMessage("Enter the domain you want to search for, such as yourbusiness.com.");
    setLoading(true);
    setMessage("");
    if (!retry) setResults([]);
    setSelectedPurchase(null);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch("/api/domains/search", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ domain: retry ?? query.trim() }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "The domain search service returned an invalid response.");
      setResults(previous => retry ? previous.map(row => row.domain === retry ? data.results?.[0] ?? row : row) : data.results ?? []);
      setSelectedPurchase(null);
      setPurchasesEnabled(data.purchasesEnabled === true);
      if (!data.configured) setMessage(data.message ?? "Domain service is being configured. Please try again later.");
    } catch (error) {
      setMessage(userFacingError(error, "We could not search for that domain. Check the spelling and try again."));
    } finally {
      setLoading(false);
    }
  }

  function choosePurchase(item: DomainAvailability, method: PurchaseMethod) {
    setSelectedPurchase({ domain: item.domain, method, priceCents: item.priceCents, renewalPriceCents: item.renewalPriceCents });
    setMessage("");
    window.setTimeout(() => {
      ownerDetailsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      ownerDetailsHeadingRef.current?.focus({ preventScroll: true });
    }, 50);
  }

  const walletAttempt = React.useRef(new Map<string, string>());
  async function buy(domain: string, method: PurchaseMethod) {
    if (!user) return setMessage("Sign in first, then return here to buy your domain.");
    if (!registrantReady) return setMessage("Complete the domain owner details and accept the registration terms before continuing.");
    setLoading(true);
    setMessage("");
    try {
      const headers = await getAuthHeaders();
      if (!walletAttempt.current.has(domain)) walletAttempt.current.set(domain, crypto.randomUUID());
      const endpoint = method === "wallet" ? "/api/domains/checkout/wallet" : "/api/domains/checkout/initialize";
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ domain, registrant, acceptRegistrarTerms, templateId: linking ? templateId : undefined, templateSiteId: linking ? templateSiteId : undefined, expectedAmount: selectedPurchase?.priceCents, idempotencyKey: walletAttempt.current.get(domain) }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "We could not complete the domain purchase. Check your orders before trying again.");
      if (data.authorizationUrl) window.location.href = data.authorizationUrl;
      else if (method === "wallet" && response.status === 202) {
        const pendingMessage = data.error ?? "Your payment is confirmed and domain registration is being verified.";
        setMessage(pendingMessage);
        toast.info("Domain registration is being verified", { description: pendingMessage, duration: 8000 });
      } else if (method === "wallet" && data.order?.registrationStatus === "registered") {
        trackDomainPurchase(data.order?.paystackReference ?? data.order?.id ?? "", domain.split(".").at(-1) ?? "");
        const successMessage = `${domain} was purchased and registered successfully.`;
        setMessage(successMessage);
        toast.success("Domain purchase successful!", { description: successMessage, duration: 8000 });
      } else {
        setMessage(data.message ?? "Secure checkout will be available when the payment service is ready.");
      }
    } catch (error) {
      setMessage(userFacingError(error, "We could not start the domain purchase. Check your orders before trying again."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="page-shell max-w-6xl">
      <section className="rounded-3xl bg-primary/[0.08] px-5 py-12 text-center sm:px-12 sm:py-16">
        <ShieldCheck className="mx-auto size-8 text-primary" aria-hidden="true" />
        <p className="mt-5 text-sm font-semibold text-primary">Your business address online</p>
        <h1 className="mt-2 text-balance text-4xl font-semibold tracking-tight sm:text-6xl">{linking ? "Publish on your own domain" : "Find a domain for your business"}</h1>
        <p className="mx-auto mt-4 max-w-2xl text-pretty leading-7 text-muted-foreground">{linking ? "Choose an address for your website. EazyTool will keep it connected to the correct template project." : "A domain is the address people type to visit your website, such as yourbusiness.com. Search below to see what is available."}</p>
        {linking && <p className="mx-auto mt-5 max-w-xl rounded-xl border bg-background/70 px-4 py-3 text-sm">Connecting <strong>{templateId === "elite-broker" ? "ELITE BROKER" : "Volterra"}</strong> website <code>{templateSiteId}</code></p>}
        <form onSubmit={(event) => void search(event)} className="mx-auto mt-8 flex max-w-2xl flex-col gap-2 sm:flex-row">
          <div className="relative flex-1"><Search className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><input aria-label="Domain name" disabled={loading} value={query} onChange={(event) => updateQuery(event.target.value)} placeholder="yourbusiness.com" className="h-12 w-full rounded-xl border bg-background pl-11 pr-4 outline-none focus:ring-2 focus:ring-ring" /></div>
          <Button data-tour="domain-search" type="submit" disabled={loading} className="sm:min-w-28">{loading ? <><Loader2 className="size-4 animate-spin" />Checking availability…</> : "Search"}</Button>
        </form>
        <div className="mt-5 flex flex-wrap justify-center gap-2 text-xs text-muted-foreground">{COMMON_TLDS.map((tld) => <button type="button" disabled={loading} key={tld} onClick={() => updateQuery(`${query.trim().split(".")[0] || "yourbusiness"}${tld}`)} className="min-h-9 rounded-full border px-3 py-1 hover:bg-background">{tld}</button>)}</div>
        {message && <p role="status" className="mx-auto mt-5 max-w-2xl rounded-xl border bg-background/70 px-4 py-3 text-sm">{message}</p>}
      </section>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">{["Search for a name", "Choose a domain and payment method", "Add owner details and continue"].map((step, index) => <div key={step} className="surface-card flex items-center gap-3 p-4"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{index + 1}</span><span className="text-sm font-medium">{step}</span></div>)}</div>
      <HelpCallout className="mt-5" title={purchasesEnabled ? "What happens after you buy?" : "Availability search is ready"}>{purchasesEnabled ? "Payment is confirmed first. Registration then starts with the domain provider. Your dashboard will show whether setup is pending, complete, or needs attention. You are never shown a successful registration until the provider confirms it." : "You can check which names are available. Purchasing and payment are temporarily disabled while live registration is being completed."}</HelpCallout>

      <section className="mt-10" aria-labelledby="domain-results-title"><h2 id="domain-results-title" className="text-xl font-semibold">Search results</h2>{results.length > 0 ? <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{results.map((item) => { const walletSelected = selectedPurchase?.domain === item.domain && selectedPurchase.method === "wallet"; const paystackSelected = selectedPurchase?.domain === item.domain && selectedPurchase.method === "paystack"; return <article key={item.domain} className={`surface-card p-5 transition ${selectedPurchase?.domain === item.domain ? "ring-2 ring-primary" : ""}`}><div className="flex items-start justify-between gap-3"><span className="break-all font-semibold">{item.domain}</span><span className={`inline-flex items-center gap-1 text-sm font-medium ${item.available && !item.premium ? "text-emerald-600" : "text-muted-foreground"}`}>{item.available && !item.premium && <CheckCircle2 className="size-4" />}{item.unsupported ? "Unsupported extension" : item.invalid ? "Invalid name" : item.lookupFailed ? "Unverified" : !item.available ? "Already registered" : item.premium ? "Premium — quote required" : item.available ? "Available" : "Unavailable"}</span></div>{item.lookupFailed && <p className="mt-3 text-sm text-amber-700 dark:text-amber-300">We couldn’t verify this domain. <button type="button" disabled={loading} className="underline" onClick={(event) => void search(event, item.domain)}>Retry</button></p>}{item.transferPriceCents && <p className="mt-3 text-sm">Transfer {domainPriceNaira(item.transferPriceCents)}</p>}{item.purchasable && item.priceCents !== undefined ? <><p className="mt-4 text-sm text-muted-foreground">{domainPriceNaira(item.priceCents)} for the first year</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Renews at {item.renewalPriceCents ? domainPriceNaira(item.renewalPriceCents) : "the price shown before renewal"} per year.</p></> : <p className="mt-4 text-sm text-muted-foreground">{item.available ? "Online checkout unavailable for this name." : ""}</p>}{item.available && item.purchasable && <div className="mt-4 grid gap-2"><Button aria-pressed={walletSelected} disabled={!item.purchasable || !purchasesEnabled || !item.available || item.premium || loading} onClick={() => choosePurchase(item, "wallet")} variant={walletSelected ? "default" : "outline"}>{walletSelected && <CheckCircle2 className="size-4" />}{!item.purchasable ? "Pricing coming soon" : purchasesEnabled ? (walletSelected ? "Wallet selected" : "Pay with wallet") : "Purchasing coming soon"}</Button><Button aria-pressed={paystackSelected} variant={paystackSelected ? "default" : "secondary"} disabled={!item.purchasable || !purchasesEnabled || !item.available || item.premium || loading} onClick={() => choosePurchase(item, "paystack")}>{paystackSelected && <CheckCircle2 className="size-4" />}{!item.purchasable ? "Not available for purchase yet" : purchasesEnabled ? (paystackSelected ? "Secure payment selected" : linking ? "Pay securely and connect" : "Pay securely") : "Payments disabled"}</Button></div>}{item.available && item.purchasable && purchasesEnabled && <p className="mt-3 text-xs text-muted-foreground">Choose how you want to pay, then add the owner details.</p>}</article>; })}</div> : <div className="mt-4 rounded-3xl border border-dashed px-6 py-14 text-center"><Search className="mx-auto size-8 text-muted-foreground" /><p className="mt-3 font-medium">Start with a domain search</p><p className="mt-1 text-sm text-muted-foreground">Enter the name you want. Enter a name alone to compare extensions, or a full domain to check one.</p></div>}</section>

      {selectedPurchase && <section data-tour="domain-owner" ref={ownerDetailsRef} className="mt-8 scroll-mt-24 rounded-3xl border bg-card p-5 sm:p-6"><div className="flex items-start gap-3"><Globe2 className="mt-1 size-5 text-primary" /><div><p className="text-xs font-semibold uppercase tracking-wide text-primary">Final step</p><h2 ref={ownerDetailsHeadingRef} tabIndex={-1} className="mt-1 text-xl font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">Domain owner contact details</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">Enter the legal owner information for <strong className="text-foreground">{selectedPurchase.domain}</strong>. Your signed-in email address is used automatically.</p></div></div><div className="mt-5 rounded-2xl bg-primary/[0.07] p-4 text-sm"><div className="grid gap-2 sm:grid-cols-2 sm:items-center"><div><p className="font-semibold">{selectedPurchase.domain}</p><p className="mt-1 text-xs text-muted-foreground">Renews at {selectedPurchase.renewalPriceCents ? domainPriceNaira(selectedPurchase.renewalPriceCents) : "the price shown before renewal"} per year</p></div><div className="sm:text-right"><p className="text-lg font-semibold">{selectedPurchase.priceCents !== undefined ? domainPriceNaira(selectedPurchase.priceCents) : "Price unavailable"}</p><p className="text-xs text-muted-foreground">First year · {selectedPurchase.method === "wallet" ? "EazyTool Wallet" : "Secure checkout"}</p></div></div></div><form onSubmit={(event) => { event.preventDefault(); void buy(selectedPurchase.domain, selectedPurchase.method); }}><div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{ownerFields.map(([key, label, placeholder]) => <label key={key} className="space-y-2 text-sm font-medium"><span>{label}{key !== "organization" && <span className="text-destructive"> *</span>}</span><Input value={registrant[key]} placeholder={placeholder} onChange={(event) => setRegistrant((current) => ({ ...current, [key]: event.target.value }))} /></label>)}</div><label className="mt-5 flex min-h-11 items-start gap-3 rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground"><input type="checkbox" checked={acceptRegistrarTerms} onChange={(event) => setAcceptRegistrarTerms(event.target.checked)} className="mt-1 size-4" /><span>I confirm these details are accurate and accept the <Link href="/legal/terms" className="font-medium text-primary underline">domain registration terms</Link>.</span></label>{message && <p role="status" className="mt-5 rounded-xl border bg-background px-4 py-3 text-sm">{message}</p>}<div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end"><Button type="button" variant="ghost" onClick={() => { setSelectedPurchase(null); setMessage(""); }} disabled={loading}>Choose another domain</Button><Button type="submit" disabled={!registrantReady || loading} className="sm:min-w-56">{loading ? <><Loader2 className="size-4 animate-spin" />Processing…</> : selectedPurchase.method === "wallet" ? `Confirm and pay ${selectedPurchase.priceCents !== undefined ? domainPriceNaira(selectedPurchase.priceCents) : "with wallet"}` : "Continue to secure payment"}</Button></div>{!registrantReady && <p className="mt-3 text-right text-xs text-muted-foreground">Complete every required field and accept the terms to continue.</p>}</form></section>}
      <p className="mt-10 text-center text-sm text-muted-foreground">Already own or recently purchased a domain? <Link href="/dashboard/domains" className="font-medium text-primary hover:underline">View your domains</Link></p>
    </main>
  );
}
