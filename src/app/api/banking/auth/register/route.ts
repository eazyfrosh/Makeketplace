import { NextResponse } from "next/server";

import { verifyCaller } from "@/lib/licensing/verify-auth";
import { hashSecret } from "@/lib/banking/crypto";
import { randomUUID } from "node:crypto";
import { signBankingSession } from "@/lib/banking/session";
import { checkAndRecordPinAttempt } from "@/lib/banking/store";
import { getOrBootstrapAccount } from "@/lib/banking/bootstrap";
import { createOwnedBankingProfile } from "@/lib/banking/owned-profiles";
import { syncNovaBankCredential } from "@/lib/banking/novabank";
import { saveVerifiedBankingPassword } from "@/lib/banking/credential-vault";
import type { BankingProfile } from "@/lib/banking/types";

interface RegisterBody {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

export async function POST(request: Request) {
  const caller = await verifyCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const body = (await request.json().catch(() => null)) as RegisterBody | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const firstName = typeof body?.firstName === "string" ? body.firstName.trim() : "";
  const lastName = typeof body?.lastName === "string" ? body.lastName.trim() : "";
  const password = body?.password;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !firstName || !lastName || firstName.length > 100 || lastName.length > 100 || typeof password !== "string" || password.length < 8 || password.length > 4096) {
    return NextResponse.json(
      { error: "Enter a valid email, a password of at least 8 characters, and your name." },
      { status: 400 },
    );
  }

  const attempt = await checkAndRecordPinAttempt(`banking-register:${caller.uid}`);
  if (!attempt.allowed) return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 });
  const profileId = `bank_${randomUUID()}`;

  const now = new Date().toISOString();
  const profile: BankingProfile = {
    userId: profileId,
    ownerUserId: caller.uid,
    transactionPin: null,
    email,
    passwordHash: hashSecret(password),
    firstName,
    lastName,
    createdAt: now,
    updatedAt: now,
  };
  try { await createOwnedBankingProfile(profile); } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create banking profile.";
    return NextResponse.json({ error: message.includes("already registered") ? message : "Banking profile creation is temporarily unavailable." }, { status: message.includes("already registered") ? 409 : 503 });
  }

  await getOrBootstrapAccount(profileId, `${firstName} ${lastName}`);
  await saveVerifiedBankingPassword(profile, password);

  const novaBankSync = await syncNovaBankCredential({ email, password, firstName, lastName });
  if (!novaBankSync.ok) {
    console.warn("[banking/auth/register] NovaBank credential sync skipped:", novaBankSync.error);
  }

  const token = await signBankingSession(profileId, caller.uid);
  return NextResponse.json({ token });
}
