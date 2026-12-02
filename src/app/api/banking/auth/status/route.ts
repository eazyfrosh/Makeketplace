import { NextResponse } from "next/server";

import { verifyCaller } from "@/lib/licensing/verify-auth";
import { verifyBankingSession } from "@/lib/banking/session";
import { getBankingProfile } from "@/lib/banking/store";
import { verifyCaller as verifyProfileCaller } from "@/lib/banking/verify-auth";
import { hasOwnedBankingProfiles } from "@/lib/banking/owned-profiles";

export async function GET(request: Request) {
  const caller = await verifyCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const active = await verifyProfileCaller(request);
  const profile = await getBankingProfile(active?.uid ?? caller.uid);
  const hasAccount = Boolean(profile?.passwordHash) || await hasOwnedBankingProfiles(caller.uid);
  const sessionValid = Boolean(active) && hasAccount && (await verifyBankingSession(request, active!.uid));

  return NextResponse.json({ hasAccount, sessionValid });
}
