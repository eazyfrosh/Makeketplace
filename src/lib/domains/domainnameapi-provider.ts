import "server-only";

import { createHash } from "node:crypto";
import { isDomainConnectorConfigured, signedConnectorRequest } from "@/lib/domains/connector-client";
import { dnsRecordsMatch, relativeDnsHost } from "@/lib/domains/dns-records";
import { DomainProviderError, type DomainProvider, type DomainProviderStatus, type RegisteredDomain } from "@/lib/domains/provider";
import { normalizeDomain, type DnsRecord, type Registrant } from "@/types/domains";

type Environment = "test" | "production";
type Config = { resellerId: string; apiKey: string; baseUrl: string; environment: Environment; nameservers: string[] };
type Json = Record<string, unknown>;
type ZoneRecordSet = { name?: unknown; ttl?: unknown; type?: unknown; records?: unknown };
type ConnectorProviderResponse = { providerStatus?: unknown; body?: unknown };

const PROD_URL = "https://api.domainresellerapi.com/api/v1";
const TEST_URL = "https://ote.domainresellerapi.com/api/v1";
let requestTail: Promise<void> = Promise.resolve();
let nextRequestAt = 0;

async function paceRequest(chargeable: boolean, path: string) {
  // The provider's SDK spaces DNS-zone calls by one second. Provisioning
  // performs several reads/writes in a row, so use the same conservative gap.
  const minimumGap = chargeable ? 3_000 : path.startsWith("domains/zones") ? 1_000 : 550;
  const turn = requestTail.then(async () => {
    const wait = Math.max(0, nextRequestAt - Date.now());
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    nextRequestAt = Date.now() + minimumGap;
  });
  requestTail = turn.catch(() => undefined);
  await turn;
}

function config(): Config | null {
  const resellerId = process.env.DOMAINNAMEAPI_RESELLER_ID?.trim();
  const apiKey = process.env.DOMAINNAMEAPI_API_KEY?.trim();
  const environment: Environment = process.env.DOMAINNAMEAPI_ENVIRONMENT === "production" ? "production" : "test";
  const baseUrl = (process.env.DOMAINNAMEAPI_BASE_URL?.trim() || (environment === "production" ? PROD_URL : TEST_URL)).replace(/\/$/, "");
  const nameservers = (process.env.DOMAINNAMEAPI_DEFAULT_NAMESERVERS || "tr.apiname.com,eu.apiname.com").split(",").map((value) => value.trim()).filter(Boolean);
  if (process.env.VERCEL_ENV === "production" && environment !== "production") return null;
  if (baseUrl !== (environment === "production" ? PROD_URL : TEST_URL)) return null;
  if ((process.env.RESELLERCLUB_CONNECTOR_URL || process.env.RESELLERCLUB_CONNECTOR_SECRET) && !isDomainConnectorConfigured()) return null;
  if (!resellerId || !apiKey || nameservers.length < 2) return null;
  return { resellerId, apiKey, baseUrl, environment, nameservers };
}

function providerMessage(status: number, body: Json | null) {
  const nestedError = asObject(body?.error);
  const rawCode = String(body?.code ?? body?.errorCode ?? nestedError.code ?? nestedError.Code ?? "").replace(/^API_/i, "");
  if (status === 429 || rawCode === "361") return "The domain provider is temporarily busy. Please try again shortly.";
  if (rawCode === "350") return "The domain provider account has insufficient funds.";
  if (rawCode === "362") return "This premium domain cannot be registered at the standard price.";
  if (rawCode === "301") return "Domain Name API rejected the connector IP address. The provider whitelist must include the connector's current outbound IP.";
  if (status === 401) return "Domain Name API rejected the live Reseller ID or API key.";
  if (status === 403) return "Domain Name API denied this DNS operation. Check the account's API and DNS permissions.";
  return "The domain provider rejected the request.";
}

function providerErrorCode(body: Json | null) {
  const nestedError = asObject(body?.error);
  const value = String(nestedError.code ?? body?.errorCode ?? body?.code ?? nestedError.Code ?? "unknown").replace(/^API_/i, "");
  return /^[a-zA-Z0-9_.:-]{1,80}$/.test(value) ? value : "unknown";
}

function providerEnvelopeError(body: Json) {
  const nestedError = asObject(body.error);
  const rawCode = body.errorCode ?? body.code ?? nestedError.code;
  const success = body.success ?? body.isSuccess ?? body.IsSuccess;
  const explicitFailure = String(body.result ?? "").toUpperCase() === "ERROR" || String(body.OperationResult ?? "").toUpperCase() === "FAILED" || success === false;
  if (explicitFailure) return true;
  if (success === true) return false;
  return rawCode !== undefined && String(rawCode) !== "0" && String(rawCode).toLowerCase() !== "success";
}

async function request<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, data?: unknown, chargeable = false): Promise<T> {
  const current = config();
  if (!current) throw new DomainProviderError("PROVIDER_NOT_CONFIGURED", "Domain Name API credentials are not configured.");
  const url = new URL(`${current.baseUrl}/${path.replace(/^\//, "")}`);
  const options: RequestInit = { method, redirect: "error", cache: "no-store", headers: { "X-API-KEY": current.apiKey, "__reseller": current.resellerId, Accept: "application/json", "Content-Type": "application/json" } };
  if (method === "GET" || method === "DELETE") {
    if (data && typeof data === "object") for (const [key, value] of Object.entries(data as Json)) if (value !== undefined) url.searchParams.set(key, String(value));
  } else if (data !== undefined) options.body = JSON.stringify(data);
  const search = path === "domains/search";
  const attempts = search || method === "GET" ? 2 : 1;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, 750 * 2 ** (attempt - 1) + Math.random() * 250));
    await paceRequest(chargeable, path);
    let responseStatus = 0;
    let responseOk = false;
    let body: T & Json | null = null;
    try {
      if (isDomainConnectorConfigured()) {
        const operation = connectorOperation(method, url.pathname.replace(/^\/api\/v1\//, ""));
        const result = await signedConnectorRequest("/v1/domainnameapi", {
          operation,
          resellerId: current.resellerId,
          apiKey: current.apiKey,
          environment: current.environment,
          params: Object.fromEntries(url.searchParams.entries()),
          body: method === "GET" || method === "DELETE" ? null : data ?? null,
        }) as ConnectorProviderResponse;
        responseStatus = Number(result.providerStatus ?? 0);
        responseOk = responseStatus >= 200 && responseStatus < 300;
        body = (result.body ?? null) as T & Json | null;
      } else {
        const response = await fetch(url, { ...options, signal: AbortSignal.timeout(20_000) });
        responseStatus = response.status;
        responseOk = response.ok;
        body = await response.json().catch(() => null) as T & Json | null;
      }
    } catch (error) {
      console.error("Registrar transport failure", { operation: path.split("?")[0], attempt, code: error instanceof DomainProviderError ? error.code : "NETWORK", connector: isDomainConnectorConfigured() });
      if (error instanceof DomainProviderError && error.code !== "PROVIDER_UNREACHABLE") throw error;
      if (!chargeable && attempt + 1 < attempts) continue;
      throw new DomainProviderError(chargeable ? "PROVIDER_OUTCOME_UNKNOWN" : "PROVIDER_UNREACHABLE", chargeable ? "The provider response is uncertain and requires reconciliation." : "Domain Name API could not be reached.");
    }
    // Several successful DNS write endpoints intentionally return HTTP 200
    // without a JSON response body. The HTTP status is authoritative there.
    const code = providerErrorCode(body);
    const state = String(asObject(body?.info).status ?? "").toUpperCase();
    if (search && (code.endsWith(":Domain:10004") || state === "UNSUPPORTEDTLD")) throw new DomainProviderError("UNSUPPORTED_TLD", "Unsupported extension.");
    if (search && (code.endsWith(":Domain:10005") || state === "INVALIDDOMAINNAME")) throw new DomainProviderError("INVALID_DOMAIN", "Invalid domain.");
    if (chargeable && (!body || responseStatus >= 500 || responseStatus === 408 || !responseStatus)) throw new DomainProviderError("PROVIDER_OUTCOME_UNKNOWN", "Registration needs review.");
    if (search && (responseStatus >= 500 || responseStatus === 408 || !responseStatus || code.endsWith(":Domain:10017") || (responseOk && !body?.error && body?.success !== false && !["AVAILABLE", "NOTAVAILABLE"].includes(state)))) {
      console.warn("Temporary registrar lookup failure", { responseStatus, code, attempt });
      if (attempt + 1 < attempts) continue;
      throw new DomainProviderError("PROVIDER_UNREACHABLE", "Lookup temporarily unavailable.");
    }
    if (responseOk && (body === null || !providerEnvelopeError(body))) return (body ?? {}) as T;
    const message = providerMessage(responseStatus, body);
    const duplicateDnsRecord = method === "POST" && path.split("?")[0] === "domains/zones"
      && responseStatus === 403 && providerErrorCode(body) === "Dna.DomainService:Zone:10001";
    if (!duplicateDnsRecord) console.error("Domain Name API request rejected", {
      operation: `${method} ${path.split("?")[0]}`,
      status: responseStatus,
      code: providerErrorCode(body),
      transport: isDomainConnectorConfigured() ? "fixed-ip-connector" : "direct",
    });
    if (!chargeable && attempt + 1 < attempts && (responseStatus === 429 || /temporarily busy/i.test(message))) continue;
    if (duplicateDnsRecord) {
      throw new DomainProviderError("DNS_RECORD_ALREADY_EXISTS", "The DNS record already exists at the registrar.");
    }
    if (/insufficient funds/i.test(message)) throw new DomainProviderError("INSUFFICIENT_PROVIDER_FUNDS", message);
    if (/premium domain/i.test(message)) throw new DomainProviderError("PREMIUM_DOMAIN", message);
    throw new DomainProviderError("PROVIDER_REJECTED", message);
  }
  throw new DomainProviderError("PROVIDER_UNREACHABLE", "Domain Name API could not be reached.");
}

function connectorOperation(method: string, path: string) {
  const key = `${method} ${path}`;
  const operations: Record<string, string> = {
    "GET deposit/accounts/me": "account",
    "POST domains/search": "search",
    "POST domains/register-with-contacts": "register",
    "GET domains/info": "info",
    "GET domains/zones": "dns_list",
    "POST domains/zones": "dns_create",
    "PUT domains/zones": "dns_update",
    "DELETE domains/zones": "dns_delete",
    "POST domains/zones/apply": "dns_apply",
    "POST domains/renew": "renew",
    "POST domains/transfer": "transfer",
  };
  const operation = operations[key];
  if (!operation) throw new DomainProviderError("UNSUPPORTED_OPERATION", "This registrar operation is not available through the fixed-IP connector.");
  return operation;
}

function contact(registrant: Registrant, type: "Administrative" | "Billing" | "Technical" | "Registrant") {
  const parts = registrant.name.trim().split(/\s+/); const firstName = parts.shift() || registrant.name; const lastName = parts.join(" ") || firstName;
  const digits = (registrant.phone || "").replace(/\D/g, ""); const countryCode = registrant.country === "NG" ? "234" : "1"; const phone = digits.startsWith(countryCode) ? digits.slice(countryCode.length) : digits.replace(/^0/, "");
  const contactType = type === "Administrative" ? "Admin" : type === "Technical" ? "Tech" : type;
  return { contactType, firstName, lastName, companyName: registrant.organization || "N/A", eMail: registrant.email, address: registrant.address || "", city: registrant.city || "", country: registrant.country || "NG", state: registrant.state || "", postalCode: registrant.postalCode || "", phone, phoneCountryCode: countryCode, fax: phone, faxCountryCode: countryCode, discloseFlag: false };
}

function contacts(registrant: Registrant) { return (["Administrative", "Billing", "Technical", "Registrant"] as const).map((type) => contact(registrant, type)); }
function asObject(value: unknown): Json { return value && typeof value === "object" ? value as Json : {}; }
function parseDate(value: unknown) { return typeof value === "string" && value ? value : null; }
function mapDomain(domain: string, payload: Json): RegisteredDomain {
  const dates = asObject(payload.dates ?? payload.Dates);
  const normalized = normalizeDomain(String(payload.domainName ?? payload.DomainName ?? domain));
  const reference = payload.domainId ?? payload.id ?? payload.ID ?? payload.orderId;
  return { providerDomainId: normalized, providerReference: reference === undefined ? undefined : String(reference), domain: normalized, status: String(payload.status ?? payload.Status ?? "pending"), registeredAt: parseDate(dates.start ?? dates.Start ?? payload.startDate), expiresAt: parseDate(payload.expirationDate ?? dates.expiration ?? dates.Expiration) };
}

function tldParts(domain: string) { const normalized = normalizeDomain(domain); const pieces = normalized.split("."); return { name: pieces[0], tld: pieces.slice(1).join(".") }; }

const SUPPORTED_DNS_TYPES = new Set<DnsRecord["type"]>(["A", "AAAA", "CNAME", "MX", "TXT"]);

function qualifiedDnsHost(host: string, domain: string) {
  const relative = relativeDnsHost(host, domain);
  return relative ? `${relative}.${normalizeDomain(domain)}` : normalizeDomain(domain);
}

function providerDnsContent(record: DnsRecord) {
  if (record.type === "MX" && Number.isFinite(record.priority) && !/^\d+\s+/.test(record.value.trim())) return `${record.priority} ${record.value.trim()}`;
  const value = record.value.trim();
  return record.type === "TXT" && /^"[^"]*"$/.test(value) ? value.slice(1, -1) : value;
}

function parseDnsContent(type: DnsRecord["type"], content: string) {
  if (type !== "MX") return { value: content };
  const match = content.trim().match(/^(\d+)\s+(.+)$/);
  return match ? { value: match[2], priority: Number(match[1]) } : { value: content };
}

function parseZoneRecords(domain: string, payload: unknown): DnsRecord[] {
  if (!Array.isArray(payload)) throw new DomainProviderError("PROVIDER_REJECTED", "Domain Name API returned an unexpected DNS zone response.");
  const result: DnsRecord[] = [];
  for (const rawSet of payload) {
    const set = rawSet as ZoneRecordSet;
    const type = String(set.type ?? "").toUpperCase() as DnsRecord["type"];
    if (!SUPPORTED_DNS_TYPES.has(type)) continue;
    const ttlValue = Number(set.ttl ?? 3600);
    const ttl = Number.isFinite(ttlValue) ? Math.min(86400, Math.max(1, Math.trunc(ttlValue))) : 3600;
    const host = relativeDnsHost(String(set.name ?? ""), domain);
    if (!Array.isArray(set.records)) continue;
    for (const rawRecord of set.records) {
      const row = asObject(rawRecord);
      if (row.disabled === true || typeof row.content !== "string" || !row.content.trim()) continue;
      const parsed = parseDnsContent(type, row.content.trim());
      result.push({ host, type, value: parsed.value, ttl, ...(parsed.priority === undefined ? {} : { priority: parsed.priority }) });
    }
  }
  return result;
}

export class DomainNameApiProvider implements DomainProvider {
  readonly name = "domainnameapi";
  isConfigured() { return config() !== null; }
  async searchAvailability(domain: string) {
    const normalized = normalizeDomain(domain); const { name, tld } = tldParts(normalized);
    const response = await request<Json>("POST", "domains/search", { domainName: normalized });
    const item = asObject(response.info); const status = String(item.status ?? "unknown").trim().toLowerCase(); const price = Number(item.price);
    if (response.success !== true || String(item.domainName).toLowerCase() !== normalized || !["available", "notavailable"].includes(status)) {
      throw new DomainProviderError("PROVIDER_REJECTED", "Unconfirmed domain lookup.");
    }
    const quoted = item.period === 1 && item.isDocumentRequired === false && item.isPremium === false && typeof item.price === "number" && price > 0 && Number.isSafeInteger(Math.round(price * 100));
    return { domain: normalized, available: status === "available", providerStatus: status, premium: item.isPremium === true, providerPriceMinor: quoted ? Math.round(price * 100) : undefined, providerCurrency: typeof item.currency === "string" ? item.currency : undefined, name, tld };
  }
  async getPrice(domain: string, years = 1) {
    const availability = await this.searchAvailability(domain);
    if (availability.premium) throw new DomainProviderError("PREMIUM_DOMAIN", "Premium domains require an explicit provider quote.");
    if (availability.providerPriceMinor === undefined || !availability.providerCurrency) throw new DomainProviderError("PROVIDER_REJECTED", "Domain Name API did not return an authoritative price.");
    return { domain: normalizeDomain(domain), years, amountMinor: availability.providerPriceMinor, currency: availability.providerCurrency, premium: false };
  }
  async ensureBuyerAccount(input: { userId: string; registrant: Registrant }) { return { providerCustomerId: input.userId, providerContactId: createHash("sha256").update(`${input.userId}:${input.registrant.email}`).digest("hex") }; }
  async registerDomain(input: { domain: string; years: number; registrant: Registrant; idempotencyKey: string }) {
    void input.idempotencyKey;
    const current = config(); if (!current) throw new DomainProviderError("PROVIDER_NOT_CONFIGURED", "Domain Name API is not configured.");
    const result = await request<Json>("POST", "domains/register-with-contacts", { domainName: normalizeDomain(input.domain), period: input.years, nameServers: current.nameservers, contacts: contacts(input.registrant), tldAttributes: {} }, true);
    const registration = mapDomain(input.domain, result);
    if (result.success !== true || registration.domain !== normalizeDomain(input.domain) || registration.status.toLowerCase() !== "active" || !registration.providerReference || !registration.expiresAt || !Number.isFinite(Date.parse(registration.expiresAt))) {
      throw new DomainProviderError("PROVIDER_OUTCOME_UNKNOWN", "The registrar has not confirmed activation.");
    }
    return registration;
  }
  async getRegistrationStatus(providerDomainId: string) { const result = await request<Json>("GET", "domains/info", { DomainName: providerDomainId }); return mapDomain(providerDomainId, result); }
  async getNameservers(providerDomainId: string) { const result = await request<Json>("GET", "domains/info", { DomainName: providerDomainId }); const values = result.nameservers ?? result.nameServers ?? result.NameServers; return Array.isArray(values) ? values.map(String) : []; }
  private async applyDnsRecords(domain: string) { await request<Json>("POST", `domains/zones/apply?domainName=${encodeURIComponent(normalizeDomain(domain))}`, {}); }
  private async setDnsRecordSet(domain: string, host: string, type: DnsRecord["type"], records: DnsRecord[], ttl: number, existingSet: boolean) {
    if (!SUPPORTED_DNS_TYPES.has(type)) throw new DomainProviderError("UNSUPPORTED_OPERATION", `DNS record type ${type} is not supported.`);
    const contents = records.map(providerDnsContent).filter(Boolean);
    if (!contents.length) return;
    const label = relativeDnsHost(host, domain);
    const query = `domainName=${encodeURIComponent(normalizeDomain(domain))}`;
    const path = existingSet ? `domains/zones?${query}&recordName=${encodeURIComponent(label)}` : `domains/zones?${query}`;
    await request<Json>(existingSet ? "PUT" : "POST", path, { zoneStruct: { name: label, ttl: Math.min(86400, Math.max(1, Math.trunc(ttl || 3600))), type, contents: [...new Set(contents)] } });
  }
  async createDnsRecord(providerDomainId: string, record: DnsRecord) {
    const domain = normalizeDomain(providerDomainId);
    const existing = await this.getDnsStatus(domain);
    const sameSet = existing.filter((item) => relativeDnsHost(item.host, domain) === relativeDnsHost(record.host, domain) && item.type === record.type);
    if (sameSet.some((item) => dnsRecordsMatch(item, record, domain))) {
      // A previous request may have staged the record but stopped before the
      // provider's separate apply step. Applying here makes retries recover.
      await this.applyDnsRecords(domain);
      return;
    }
    try {
      await this.setDnsRecordSet(domain, record.host, record.type, [...sameSet, record], record.ttl, sameSet.length > 0);
    } catch (error) {
      if (!(error instanceof DomainProviderError && error.code === "DNS_RECORD_ALREADY_EXISTS")) throw error;
      // A concurrent setup or an earlier partial attempt can create the record
      // after our first read. Never accept the duplicate error without proof.
      const confirmed = await this.getDnsStatus(domain);
      if (!confirmed.some((item) => dnsRecordsMatch(item, record, domain))) {
        throw new DomainProviderError("PROVIDER_REJECTED", "The registrar reported a duplicate DNS record, but the expected value could not be confirmed.");
      }
    }
    await this.applyDnsRecords(domain);
  }
  async updateDnsRecord(providerDomainId: string, current: DnsRecord, next: DnsRecord) {
    const domain = normalizeDomain(providerDomainId);
    const currentHost = relativeDnsHost(current.host, domain);
    const nextHost = relativeDnsHost(next.host, domain);
    if (currentHost !== nextHost || current.type !== next.type) {
      await this.removeDnsRecord(domain, current);
      await this.createDnsRecord(domain, next);
      return;
    }
    const existing = await this.getDnsStatus(domain);
    const values = existing.filter((item) => relativeDnsHost(item.host, domain) === currentHost && item.type === current.type && !dnsRecordsMatch(item, current, domain));
    await this.setDnsRecordSet(domain, next.host, next.type, [...values, next], next.ttl, existing.some((item) => relativeDnsHost(item.host, domain) === currentHost && item.type === current.type));
    await this.applyDnsRecords(domain);
  }
  async removeDnsRecord(providerDomainId: string, record: DnsRecord) {
    const domain = normalizeDomain(providerDomainId);
    const host = relativeDnsHost(record.host, domain);
    const existing = await this.getDnsStatus(domain);
    const sameSet = existing.filter((item) => relativeDnsHost(item.host, domain) === host && item.type === record.type);
    const remaining = sameSet.filter((item) => !dnsRecordsMatch(item, record, domain));
    if (remaining.length === sameSet.length) return;
    if (remaining.length) await this.setDnsRecordSet(domain, host, record.type, remaining, remaining[0].ttl, true);
    else await request<Json>("DELETE", "domains/zones", { domainName: domain, Name: qualifiedDnsHost(host, domain), Record: providerDnsContent(record), RecordType: record.type });
    await this.applyDnsRecords(domain);
  }
  async getDnsStatus(providerDomainId: string) {
    const domain = normalizeDomain(providerDomainId);
    const result = await request<unknown>("GET", "domains/zones", { domainName: domain });
    return parseZoneRecords(domain, result);
  }
  async renewDomain(input: { providerDomainId: string; domain: string; years: number; currentExpiration: string }) {
    const previous = Date.parse(input.currentExpiration);
    if (!Number.isFinite(previous) || input.years !== 1) throw new DomainProviderError("UNSUPPORTED_OPERATION", "Check expiry and term before renewal.");
    const result = await request<Json>("POST", "domains/renew", { domainName: input.domain, period: input.years }, true);
    const updated = mapDomain(input.domain, result);
    if (result.success !== true || updated.domain !== normalizeDomain(input.domain) || updated.status.toLowerCase() !== "active" ||
        !updated.providerReference || !updated.expiresAt || !(Date.parse(updated.expiresAt) > previous)) {
      throw new DomainProviderError("PROVIDER_OUTCOME_UNKNOWN", "Renewal requires review.");
    }
    return updated;
  }
  async getExpiration(providerDomainId: string) { return (await this.getRegistrationStatus(providerDomainId)).expiresAt; }
  async transferDomain(input: { domain: string; authCode: string; years: number; registrant: Registrant; idempotencyKey: string }) { void input.idempotencyKey; const result = await request<Json>("POST", "domains/transfer", { domainName: normalizeDomain(input.domain), authCode: input.authCode, period: input.years, contacts: contacts(input.registrant) }, true); return mapDomain(input.domain, result); }
  async getStatus(): Promise<DomainProviderStatus> { const current = config(); if (!current) return { configured: false, environment: "test" }; const result = await request<Json>("GET", "deposit/accounts/me", { currency: "USD" }); const value = Number(result.usdBalance ?? 0); return { configured: true, environment: current.environment, balanceMinor: Number.isFinite(value) ? Math.round(value * 100) : undefined, currency: "USD" }; }
}

export const domainNameApiProvider = new DomainNameApiProvider();
