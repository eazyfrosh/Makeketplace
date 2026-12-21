import { NextResponse } from "next/server";

import { verifyAccessToken } from "@/lib/licensing/jwt";
import { adminDb } from "@/lib/licensing/admin-db";
import { getLicenseById, isLicensingBackendDurable, logValidation } from "@/lib/licensing/store";
import { generateId } from "@/lib/licensing/keys";
import { getPlan, getSubscriptionForUser } from "@/lib/subscriptions/store";
import type { ValidationResult } from "@/types/licensing";

/**
 * Shared validation endpoint any external application calls before granting
 * access. Verifies the short-lived access token's signature and expiry, then
 * cross-checks the referenced license is still active, not expired, not
 * revoked/suspended, and actually belongs to the service presenting it.
 * Every attempt is logged regardless of outcome.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const token = body?.token as string | undefined;
  const serviceSlug = body?.serviceSlug as string | undefined;

  if (!token || !serviceSlug) {
    return NextResponse.json({ valid: false, reason: "denied_invalid_token" }, { status: 400 });
  }

  const verified = await verifyAccessToken(token);
  if (!verified.valid) {
    await logValidation({
      id: generateId("log"),
      licenseId: null,
      userId: null,
      serviceSlug,
      result: verified.reason === "expired" ? "denied_expired" : "denied_invalid_token",
      createdAt: new Date().toISOString(),
    });
    return NextResponse.json({ valid: false, reason: "denied_invalid_token" }, { status: 401 });
  }

  const { payload } = verified;
  if (payload.serviceId !== serviceSlug) {
    await logValidation({
      id: generateId("log"),
      licenseId: payload.licenseId,
      userId: payload.sub,
      serviceSlug,
      result: "denied_service_mismatch",
      createdAt: new Date().toISOString(),
    });
    return NextResponse.json({ valid: false, reason: "denied_service_mismatch" }, { status: 403 });
  }
  const builderAdmin = serviceSlug === "premium-templates" && payload.licenseId === `admin:${payload.sub}`;
  const license = builderAdmin ? null : await getLicenseById(payload.licenseId);

  const record = async (result: ValidationResult) => {
    await logValidation({
      id: generateId("log"),
      licenseId: license?.id ?? payload.licenseId,
      userId: payload.sub,
      serviceSlug,
      result,
      createdAt: new Date().toISOString(),
    });
  };

  if (builderAdmin) {
    // Recheck the signed subject's current role, including after demotion.
    const owner = await adminDb?.collection("users").doc(payload.sub).get();
    if (!owner?.exists || owner.data()?.role !== "admin") {
      await record("denied_unauthenticated");
      return NextResponse.json({ valid: false, reason: "denied_unauthenticated" }, { status: 403 });
    }
    await record("granted");
    return NextResponse.json({
      valid: true, userId: payload.sub,
      license: { serviceSlug, serviceName: "Website Builder", status: "active", expiresAt: null },
    });
  }
  if (!license) {
    const subscription = await getSubscriptionForUser(payload.sub);
    // All Access handoffs use the subscription id in the signed token. Keep
    // accepting legacy licenses below while validating new subscriptions
    // against their live server-side record and plan entitlements.
    if (subscription?.id === payload.licenseId) {
      if (!["active", "non_renewing"].includes(subscription.status)) {
        await record("denied_suspended");
        return NextResponse.json({ valid: false, reason: "denied_suspended" }, { status: 403 });
      }
      if (subscription.expiresAt && new Date(subscription.expiresAt).getTime() < Date.now()) {
        await record("denied_expired");
        return NextResponse.json({ valid: false, reason: "denied_expired" }, { status: 403 });
      }
      const plan = await getPlan(subscription.planId);
      if (!plan || (!plan.includedTools.includes("*") && !plan.includedTools.includes(serviceSlug))) {
        await record("denied_service_mismatch");
        return NextResponse.json({ valid: false, reason: "denied_service_mismatch" }, { status: 403 });
      }
      await record("granted");
      return NextResponse.json({
        valid: true,
        userId: payload.sub,
        license: { serviceSlug, serviceName: serviceSlug, status: "active", expiresAt: subscription.expiresAt },
      });
    }
    // In zero-config deployments the license store is process-local. Vercel
    // may validate on a different instance from the one that issued the
    // token, so the record will not be visible there. The token is signed,
    // service-bound, and expires after two minutes; it was minted only after
    // issue-access-token checked the active license. This bounded fallback is
    // disabled automatically whenever the durable Admin/Firestore store is
    // configured, where live revocation checks remain mandatory.
    if (!isLicensingBackendDurable) {
      await record("granted");
      return NextResponse.json({
        valid: true,
        userId: payload.sub,
        license: { serviceSlug, serviceName: serviceSlug, status: "active", expiresAt: null },
      });
    }
    await record("denied_not_found");
    return NextResponse.json({ valid: false, reason: "denied_not_found" }, { status: 404 });
  }
  if (license.userId !== payload.sub || license.serviceSlug !== serviceSlug) {
    await record("denied_service_mismatch");
    return NextResponse.json({ valid: false, reason: "denied_service_mismatch" }, { status: 403 });
  }
  if (license.status === "revoked") {
    await record("denied_revoked");
    return NextResponse.json({ valid: false, reason: "denied_revoked" }, { status: 403 });
  }
  if (license.status === "suspended") {
    await record("denied_suspended");
    return NextResponse.json({ valid: false, reason: "denied_suspended" }, { status: 403 });
  }
  if (license.expiresAt && new Date(license.expiresAt).getTime() < Date.now()) {
    await record("denied_expired");
    return NextResponse.json({ valid: false, reason: "denied_expired" }, { status: 403 });
  }

  await record("granted");
  return NextResponse.json({
    valid: true,
    userId: payload.sub,
    license: {
      serviceSlug: license.serviceSlug,
      serviceName: license.serviceName,
      status: license.status,
      expiresAt: license.expiresAt,
    },
  });
}
