import { NextResponse } from "next/server";
import { verifyCaller } from "@/lib/banking/verify-auth";
import { getBankingProfile, checkAndRecordPinAttempt, resetPinAttempts } from "@/lib/banking/store";
import { verifySecret } from "@/lib/banking/crypto";
import { bankingCredentialStorageConfigured, decryptBankingPassword } from "@/lib/banking/credential-crypto";
import { getSavedBankingPassword } from "@/lib/banking/credential-vault";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store", "Pragma": "no-cache", "Vary": "Authorization, x-banking-session" } });

export async function GET(request: Request) {
  try {
    const caller = await verifyCaller(request);
    if (!caller) return json({ error: "Banking sign-in required." }, 401);
    if (request.headers.get("x-banking-profile") !== caller.uid) return json({ error: "Your active banking profile changed. Refresh this page." }, 409);
    const profile = await getBankingProfile(caller.uid);
    if (!profile?.email || !profile.passwordHash) return json({ error: "Banking profile not found." }, 404);
    const configured = bankingCredentialStorageConfigured();
    const saved = configured ? await getSavedBankingPassword(caller.uid) : null;
    return json({ email: profile.email, passwordSaved: Boolean(saved), configured, hasPin: Boolean(profile.transactionPin) });
  } catch { return json({ error: "Your banking login details could not be loaded. Please try again." }, 503); }
}

export async function POST(request: Request) {
  try {
    // Both the EazyTool owner and active banking profile are verified; there is no admin override.
    const caller = await verifyCaller(request);
    if (!caller) return json({ error: "Banking sign-in required." }, 401);
    if (request.headers.get("x-banking-profile") !== caller.uid) return json({ error: "Your active banking profile changed. Refresh this page." }, 409);
    if (Number(request.headers.get("content-length") || 0) > 1024) return json({ error: "Invalid verification request." }, 400);
    const raw = await request.text();
    if (raw.length > 1024) return json({ error: "Invalid verification request." }, 400);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: "Enter your four-digit transaction PIN." }, 400); }
    if (typeof body?.pin !== "string" || !/^\d{4}$/.test(body.pin)) return json({ error: "Enter your four-digit transaction PIN." }, 400);
    const attemptKey = `credential-reveal:${caller.uid}`;
    const attempt = await checkAndRecordPinAttempt(attemptKey);
    if (!attempt.allowed) return json({ error: "Too many attempts. Try again in 15 minutes." }, 429);
    const profile = await getBankingProfile(caller.uid);
    if (!profile?.email || !profile.passwordHash) return json({ error: "Banking profile not found." }, 404);
    if (!profile.transactionPin) return json({ error: "Set up your transaction PIN in banking settings first." }, 400);
    if (!verifySecret(body.pin, profile.transactionPin)) return json({ error: "Incorrect transaction PIN." }, 401);
    const saved = await getSavedBankingPassword(caller.uid);
    if (!saved) return json({ error: "Sign out of Banking and sign in again with this banking password to save it for reveal." }, 409);
    let password: string;
    try { password = decryptBankingPassword(profile, saved); }
    catch { return json({ error: "Saved login details need refreshing. Sign out of Banking and sign in again with your banking password." }, 409); }
    await resetPinAttempts(attemptKey);
    return json({ email: profile.email, password });
  } catch { return json({ error: "Your banking password could not be revealed. Please try again." }, 503); }
}
