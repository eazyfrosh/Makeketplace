import { NextResponse } from "next/server";

import { verifyAdminCaller } from "@/lib/licensing/verify-auth";
import { listPlans, listSubscriptions, savePlan } from "@/lib/subscriptions/store";
import { adminAuth, adminDb } from "@/lib/licensing/admin-db";
import type { Subscription } from "@/types/subscriptions";

export async function POST(request: Request) {
  const caller = await verifyAdminCaller(request);
  if (!caller) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  if (!adminAuth || !adminDb) return NextResponse.json({ error: "Subscription storage unavailable." }, { status: 503 });
  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
  const user = await adminAuth.getUserByEmail(email).catch(() => null);
  if (!user || user.disabled) return NextResponse.json({ error: "An active registered account is required." }, { status: 404 });
  const plan = (await listPlans())[0];
  const now = new Date();
  const expiry = new Date(now);
  expiry.setUTCMonth(expiry.getUTCMonth() + 1, 1);
  expiry.setUTCDate(Math.min(now.getUTCDate(), new Date(Date.UTC(expiry.getUTCFullYear(), expiry.getUTCMonth() + 1, 0)).getUTCDate()));
  const ref = adminDb.collection("subscriptions").doc(`complimentary_${user.uid}`);
  const subscription = await adminDb.runTransaction(async (transaction) => {
    const previous = await transaction.get(ref);
    const existing = previous.data() as Subscription | undefined;
    if (existing?.expiresAt && Date.parse(existing.expiresAt) > now.getTime()) return existing;
    const value: Subscription = {
      id: ref.id, userId: user.uid, email, planId: plan.id, planName: plan.name,
      billingCycle: "monthly", status: "active", startedAt: now.toISOString(), expiresAt: expiry.toISOString(), nextBillingAt: null,
      usageThisMonth: 0, usageLimit: plan.monthlyUsageLimit, paystackCustomerCode: null,
      paystackSubscriptionCode: null, paystackEmailToken: null, paystackAuthorizationCode: null,
      createdAt: existing?.createdAt ?? now.toISOString(), updatedAt: now.toISOString(),
    };
    transaction.set(ref, { ...value, grantSource: "admin_complimentary", grantedBy: caller.uid });
    transaction.set(adminDb!.collection("subscriptionAdminGrants").doc(`${ref.id}_${now.getTime()}`), { userId: user.uid, grantedBy: caller.uid, subscriptionId: ref.id, expiresAt: value.expiresAt, createdAt: now.toISOString() });
    return value;
  });
  return NextResponse.json({ subscription });
}

export async function GET(request: Request) {
  const caller = await verifyAdminCaller(request);
  if (!caller) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  return NextResponse.json({ plans: await listPlans(), subscriptions: await listSubscriptions() });
}

export async function PATCH(request: Request) {
  const caller = await verifyAdminCaller(request);
  if (!caller) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body?.id || typeof body.monthlyPriceCents !== "number" || typeof body.yearlyPriceCents !== "number" || typeof body.monthlyUsageLimit !== "number") {
    return NextResponse.json({ error: "Invalid plan configuration." }, { status: 400 });
  }
  const plans = await listPlans();
  const current = plans.find((plan) => plan.id === body.id);
  if (!current) return NextResponse.json({ error: "Plan not found." }, { status: 404 });
  const updated = { ...current, monthlyPriceCents: body.monthlyPriceCents, yearlyPriceCents: body.yearlyPriceCents, monthlyUsageLimit: body.monthlyUsageLimit, updatedAt: new Date().toISOString() };
  await savePlan(updated);
  return NextResponse.json({ plan: updated });
}
