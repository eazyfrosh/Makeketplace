import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

import { verifySecret } from "@/lib/banking/crypto";
import { syncUserToNovaBank } from "@/lib/banking/novabank-sync";
import { checkAndRecordPinAttempt, findBankingProfilesByEmail, resetPinAttempts } from "@/lib/banking/store";
import { verifyBankingLogin } from "@/lib/banking/verify-login";

function hasValidSecret(value: string | null): boolean {
  const expected = process.env.NOVABANK_SSO_SHARED_SECRET;
  if (!expected || !value) return false;
  const supplied = Buffer.from(value);
  const configured = Buffer.from(expected);
  return supplied.length === configured.length && timingSafeEqual(supplied, configured);
}

export async function POST(request: Request) {
  if (!hasValidSecret(request.headers.get("x-sso-secret"))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { email?: unknown; password?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !password || password.length > 4096) {
    return NextResponse.json({ error: "Incorrect email or password." }, { status: 401 });
  }

  const emailKey = createHash("sha256").update(email).digest("hex");
  const attemptKey = `novabank-login:${emailKey}`;
  const attempt = await checkAndRecordPinAttempt(attemptKey);
  if (!attempt.allowed) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  const candidates = await findBankingProfilesByEmail(email);
  const matches = [];
  for (const profile of candidates) {
    if (!profile.passwordHash || !profile.email) continue;
    const valid = profile.ownerUserId
      ? verifySecret(password, profile.passwordHash)
      : await verifyBankingLogin({
          uid: profile.userId,
          email,
          password,
          passwordHash: profile.passwordHash,
        });
    if (valid) matches.push(profile);
  }

  // Never guess when duplicate profiles share the same credentials.
  if (matches.length !== 1) {
    return NextResponse.json({ error: "Incorrect email or password." }, { status: 401 });
  }

  await resetPinAttempts(attemptKey);
  const result = await syncUserToNovaBank(matches[0].userId);
  if (!result.ok) {
    console.error("[banking/auth/novabank] NovaBank handoff failed:", result.error);
    return NextResponse.json({ error: "NovaBank sign-in is temporarily unavailable." }, { status: 502 });
  }

  return NextResponse.json({ token: result.token });
}
