import { NextResponse } from "next/server";
import { verifyCaller } from "@/lib/licensing/verify-auth";
import { registerPaidDomain } from "@/lib/domains/service";
import { areNewDomainPurchasesEnabled } from "@/lib/domains/registry";
import { getDomainOrderByReference } from "@/lib/domains/store";

const secret = process.env.PAYSTACK_SECRET_KEY;

export async function POST(request: Request) {
  if (!areNewDomainPurchasesEnabled()) return NextResponse.json({ error: "Domain purchases are not available yet. No payment or registration was processed.", code: "DOMAIN_PURCHASES_DISABLED" }, { status: 503 });
  const caller = await verifyCaller(request); if (!caller) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const body = await request.json().catch(() => ({})); const reference = String(body.reference ?? "");
  if (!reference) return NextResponse.json({ error: "Payment reference is required." }, { status: 400 });
  if (!secret) return NextResponse.json({ error: "Payment verification is not configured." }, { status: 503 });
  const pendingOrder = await getDomainOrderByReference(reference);
  if (!pendingOrder || pendingOrder.userId !== caller.uid || !pendingOrder.registrant || !pendingOrder.registrarTermsAcceptedAt) return NextResponse.json({ error: "Domain order not found or missing registrant consent." }, { status: 404 });
  const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, { headers: { Authorization: `Bearer ${secret}` }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  const data = await response.json().catch(() => null); const payment = data?.data;
  if (!response.ok || payment?.status !== "success" || payment?.reference !== reference || payment?.amount !== pendingOrder.amountCents || payment?.currency !== pendingOrder.currency || payment?.metadata?.purpose !== "domain_registration" || payment?.metadata?.userId !== caller.uid || payment?.metadata?.domain !== pendingOrder.domain || payment?.metadata?.orderId !== pendingOrder.id) return NextResponse.json({ error: "Payment could not be verified." }, { status: 402 });
  const order = await registerPaidDomain(reference, caller.uid, pendingOrder.registrant); return NextResponse.json({ order }, { status: order.registrationStatus === "needs_review" ? 202 : 200 });
}
