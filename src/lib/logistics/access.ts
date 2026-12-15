import "server-only";

import { NextResponse } from "next/server";
import { resolveServiceAccess } from "@/lib/licensing/service-access";
import type { AuthenticatedCaller } from "@/lib/licensing/verify-auth";

/** Keep shipment creation and uploads aligned with the platform's access gate. */
export async function checkLogisticsWriteAccess(caller: AuthenticatedCaller) {
  try {
    const access = await resolveServiceAccess(caller.uid, caller.role, "logistics-platform");
    if (access.allowed) return null;
    return NextResponse.json({
      error: "An active subscription or Tracking Page license is required.",
      code: "LOGISTICS_ACCESS_REQUIRED",
    }, { status: 403 });
  } catch {
    console.error("[logistics/access] entitlement lookup unavailable");
    return NextResponse.json({
      error: "Your Tracking Page access could not be checked. Please try again shortly.",
      code: "LOGISTICS_ACCESS_UNAVAILABLE",
    }, { status: 503 });
  }
}
