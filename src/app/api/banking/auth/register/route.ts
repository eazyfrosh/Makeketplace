import { NextResponse } from "next/server";

import { verifyCaller } from "@/lib/licensing/verify-auth";
import { hashSecret, verifySecret } from "@/lib/banking/crypto";
import { signBankingSession } from "@/lib/banking/session";
import { getBankingProfile, setBankingProfile } from "@/lib/banking/store";
import { getOrBootstrapAccount } from "@/lib/banking/bootstrap";
import { getBankingIdentity } from "@/lib/banking/identity";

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
  const { email, firstName, lastName } = await getBankingIdentity(caller.uid);
  const password = body?.password;

  if (!password || password.length < 8) {
    return NextResponse.json(
      { error: "Enter a valid email, a password of at least 8 characters, and your name." },
      { status: 400 },
    );
  }

  const existing = await getBankingProfile(caller.uid);
  if (existing?.passwordHash) {
    if (!verifySecret(password, existing.passwordHash)) {
      return NextResponse.json(
        { error: "A banking account already exists. Sign in with the correct banking password." },
        { status: 409 },
      );
    }
    const token = await signBankingSession(caller.uid);
    return NextResponse.json({ token, existing: true });
  }

  const now = new Date().toISOString();
  await setBankingProfile({
    userId: caller.uid,
    transactionPin: existing?.transactionPin ?? null,
    email,
    passwordHash: hashSecret(password),
    firstName,
    lastName,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  });

  await getOrBootstrapAccount(caller.uid, `${firstName} ${lastName}`);

  const token = await signBankingSession(caller.uid);
  return NextResponse.json({ token });
}
