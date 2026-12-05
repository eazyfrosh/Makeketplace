import { NextResponse } from "next/server";

import { verifyCaller } from "@/lib/licensing/verify-auth";
import { verifyBankingLogin } from "@/lib/banking/verify-login";
import { signBankingSession } from "@/lib/banking/session";
import { checkAndRecordPinAttempt, resetPinAttempts } from "@/lib/banking/store";
import { findOwnedBankingProfile } from "@/lib/banking/owned-profiles";
import { verifySecret } from "@/lib/banking/crypto";
import { syncNovaBankCredential } from "@/lib/banking/novabank";
import { saveVerifiedBankingPassword } from "@/lib/banking/credential-vault";

interface LoginBody {
  email: string;
  password: string;
}

export async function POST(request: Request) {
  const caller = await verifyCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const body = (await request.json().catch(() => null)) as LoginBody | null;
  const email = body?.email?.trim().toLowerCase();
  const password = body?.password;
  if (!email || typeof password !== "string" || !password || password.length > 4096) {
    return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
  }

  const attemptKey = `banking-login:${caller.uid}`;
  const attempt = await checkAndRecordPinAttempt(attemptKey);
  if (!attempt.allowed) {
    return NextResponse.json(
      { error: "Too many failed sign-in attempts. Try again in 15 minutes." },
      { status: 429 },
    );
  }

  const profile = await findOwnedBankingProfile(caller.uid, email);
  if (!profile?.passwordHash || !profile.email) {
    return NextResponse.json({ error: "Incorrect banking email or password." }, { status: 401 });
  }
  const valid = profile.ownerUserId
    ? verifySecret(password, profile.passwordHash)
    : caller.email.toLowerCase() === email && await verifyBankingLogin({ uid: caller.uid, email, password, passwordHash: profile.passwordHash });
  if (!valid) {
    return NextResponse.json(
      { error: `Incorrect email or password. ${attempt.remaining} attempts remaining.` },
      { status: 401 },
    );
  }
  await resetPinAttempts(attemptKey);
  await saveVerifiedBankingPassword(profile, password);

  if (profile.firstName && profile.lastName) {
    const novaBankSync = await syncNovaBankCredential({
      email,
      password,
      firstName: profile.firstName,
      lastName: profile.lastName,
    });
    if (!novaBankSync.ok) {
      console.warn("[banking/auth/login] NovaBank credential sync skipped:", novaBankSync.error);
    }
  }

  const token = await signBankingSession(profile.userId, caller.uid);
  return NextResponse.json({ token });
}
