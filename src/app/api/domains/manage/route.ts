import { NextResponse } from "next/server";
import { verifyCaller } from "@/lib/licensing/verify-auth";
import { getDomainForUser } from "@/lib/domains/store";
import { domainNameApiProvider } from "@/lib/domains/domainnameapi-provider";
import { normalizeDomain } from "@/types/domains";
export async function GET(request: Request) { const caller = await verifyCaller(request); if (!caller) return NextResponse.json({ error: "Authentication required." }, { status: 401 }); const domain = normalizeDomain(new URL(request.url).searchParams.get("domain") ?? ""); const record = await getDomainForUser(domain, caller.uid); if (record && new URL(request.url).searchParams.get("dns") === "1") {
    if (record.registrar !== "domainnameapi" || record.status !== "active" || !record.expiresAt || !(Date.parse(record.expiresAt) > Date.now())) {
      return NextResponse.json({ error: "DNS records are unavailable." }, { status: 409 });
    }
    try {
      const records = await domainNameApiProvider.getDnsStatus(record.domain);
      return NextResponse.json({ records }, { headers: { "Cache-Control": "private, no-store" } });
    } catch { return NextResponse.json({ error: "Could not load DNS records." }, { status: 503 }); }
  }
  return record ? NextResponse.json({ domain: record }) : NextResponse.json({ error: "Domain not found." }, { status: 404 }); }
export async function PATCH(request: Request) { const caller = await verifyCaller(request); if (!caller) return NextResponse.json({ error: "Authentication required." }, { status: 401 }); const body = await request.json().catch(() => ({})); const domain = normalizeDomain(String(body.domain ?? "")); const record = await getDomainForUser(domain, caller.uid); if (!record) return NextResponse.json({ error: "Domain not found." }, { status: 404 }); return NextResponse.json({ error: "Nameserver changes are temporarily disabled while the live registrar connection is being configured. No DNS change was made." }, { status: 503 }); }
