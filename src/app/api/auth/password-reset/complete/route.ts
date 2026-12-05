import { after, NextResponse } from "next/server";
import { validResetCode } from "@/lib/auth/password-reset-links";
import { consumePasswordResetQuota, resetRequestIp } from "@/lib/auth-security/password-reset-limits";
import { applyFirebasePasswordReset, deliverPasswordChangedNotice, passwordResetBackendConfigured, ResetActionError } from "@/lib/auth-security/password-reset";
import { clearLoginFailures } from "@/lib/auth-security/login-lockout";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
const json = (body: unknown, status: number) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  try {
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return json({ error: "JSON request required." }, 415);
    if (Number(request.headers.get("content-length") || 0) > 8192) return json({ error: "Invalid password reset request." }, 400);
    const raw = await request.text();
    if (raw.length > 8192) return json({ error: "Invalid password reset request." }, 400);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: "Invalid password reset request." }, 400); }
    if (!validResetCode(body?.code) || !["verify", "confirm"].includes(body.action)) return json({ error: "This reset link is invalid. Request a new one.", code: "INVALID_LINK" }, 400);
    if (body.action === "confirm" && (typeof body.password !== "string" || body.password.length < 8 || body.password.length > 128)) return json({ error: "Use a password of 8–128 characters.", code: "WEAK_PASSWORD" }, 400);
    if (!passwordResetBackendConfigured()) return json({ error: "Password reset is temporarily unavailable." }, 503);
    const quota = await consumePasswordResetQuota(body.code, resetRequestIp(request), "complete");
    if (!quota.allowed) return json({ error: "Too many attempts. Please try again later." }, 429);
    const email = await applyFirebasePasswordReset(body.code, body.action === "confirm" ? body.password : undefined);
    if (body.action === "verify") return json({ email }, 200);
    // Never let notification/cleanup failure misreport an already confirmed password change.
    try { await clearLoginFailures(email); } catch { console.error("[auth/password-reset]", { code: "LOGIN_COUNTER_CLEAR_FAILED" }); }
    try { after(() => deliverPasswordChangedNotice(email)); } catch { console.error("[auth/password-reset]", { code: "PASSWORD_CHANGED_NOTICE_SCHEDULE_FAILED" }); }
    return json({ reset: true }, 200);
  } catch (error) {
    if (error instanceof ResetActionError) {
      if (error.kind === "invalid") return json({ error: "This reset link has expired or has already been used. Request a new one.", code: "INVALID_LINK" }, 400);
      if (error.kind === "weak") return json({ error: "Choose a stronger password with a mix of letters, numbers and symbols.", code: "WEAK_PASSWORD" }, 400);
      if (error.kind === "uncertain") return json({ error: "We couldn’t confirm the result. Try signing in with your new password before requesting another reset link.", code: "RESET_OUTCOME_UNKNOWN" }, 503);
    }
    return json({ error: "Password reset is temporarily unavailable. Please try again shortly." }, 503);
  }
}
