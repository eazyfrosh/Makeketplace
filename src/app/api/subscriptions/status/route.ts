import { NextResponse } from "next/server";
import { verifyCaller } from "@/lib/licensing/verify-auth";
import { getPlan, getSubscriptionForUser } from "@/lib/subscriptions/store";
import { reconcilePendingSubscriptionForUser } from "@/lib/subscriptions/server";
import { subscriptionAccessStatus } from "@/lib/subscriptions/presentation";

export async function GET(request: Request) {
  const caller = await verifyCaller(request);
  const headers = { "Cache-Control": "private, no-store" };
  if (!caller) return NextResponse.json({ error: "Sign in required." }, { status: 401, headers });
  try {
    let subscription = await getSubscriptionForUser(caller.uid);
    if (!subscription || !["active", "non_renewing"].includes(subscription.status) ||
      Boolean(subscription.expiresAt && !(Date.parse(subscription.expiresAt) >= Date.now()))) {
      await reconcilePendingSubscriptionForUser(caller.uid).catch(() => undefined);
      subscription = await getSubscriptionForUser(caller.uid);
    }
    const plan = subscription ? await getPlan(subscription.planId) : null;
    return NextResponse.json(subscriptionAccessStatus(subscription, plan, caller.role), { headers });
  } catch {
    return NextResponse.json({ error: "Subscription status is temporarily unavailable." }, { status: 503, headers });
  }
}
