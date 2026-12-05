import { after, NextResponse } from "next/server";
import { PASSWORD_RESET_MESSAGE } from "@/lib/auth/password-reset-links";
import { consumePasswordResetQuota, resetRequestIp } from "@/lib/auth-security/password-reset-limits";
import { deliverPasswordReset, passwordResetRequestConfigured } from "@/lib/auth-security/password-reset";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
const json = (body: unknown, status: number, retryAfter?: number) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...(retryAfter ? { "Retry-After": String(retryAfter) } : {}) } });

export async function POST(request: Request) {
  try {
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return json({ error: "JSON request required." }, 415);
    if (Number(request.headers.get("content-length") || 0) > 2048) return json({ error: "Enter a valid email address." }, 400);
    const raw = await request.text();
    if (raw.length > 2048) return json({ error: "Enter a valid email address." }, 400);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: "Enter a valid email address." }, 400); }
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || /[\r\n]/.test(email)) return json({ error: "Enter a valid email address." }, 400);
    if (!passwordResetRequestConfigured()) return json({ error: "Password reset is temporarily unavailable. Please contact support@eazytool.app." }, 503);
    const quota = await consumePasswordResetQuota(email, resetRequestIp(request), "request");
    if (!quota.allowed && quota.reason === "ip") return json({ error: "Too many reset requests. Please try again later." }, 429, quota.retryAfter);
    // Perform account lookup/delivery after the same neutral response. No account-existence timing signal.
    if (quota.allowed) after(() => deliverPasswordReset(email));
    return json({ message: PASSWORD_RESET_MESSAGE }, 202);
  } catch { return json({ error: "Password reset is temporarily unavailable. Please try again shortly." }, 503); }
}
