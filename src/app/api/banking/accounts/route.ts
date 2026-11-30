import { NextResponse } from "next/server";

import { verifyCaller } from "@/lib/licensing/verify-auth";
import { verifyBankingSession } from "@/lib/banking/session";
import { createEmptyAccount } from "@/lib/banking/bootstrap";
import { getBankingProfile } from "@/lib/banking/store";

interface CreateAccountBody {
  name?: string;
}

export async function POST(request: Request) {
  const caller = await verifyCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!(await verifyBankingSession(request, caller.uid))) {
    return NextResponse.json({ error: "Banking sign-in required." }, { status: 401 });
  }

  const profile = await getBankingProfile(caller.uid);
  if (!profile?.passwordHash) {
    return NextResponse.json({ error: "No banking account found. Sign up first." }, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as CreateAccountBody | null;
  const name = body?.name?.trim();
  if (!name || name.length < 2 || name.length > 40) {
    return NextResponse.json({ error: "Account name must be between 2 and 40 characters." }, { status: 400 });
  }

  const { account } = await createEmptyAccount(
    caller.uid,
    `${profile.firstName ?? ""} ${profile.lastName ?? ""}`.trim() || caller.email.split("@")[0] || "CARDHOLDER",
    name,
    false,
  );

  return NextResponse.json({ account }, { status: 201 });
}
