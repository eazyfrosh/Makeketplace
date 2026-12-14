import { NextResponse } from "next/server";

import { verifyCaller } from "@/lib/banking/verify-auth";
import { verifyBankingSession } from "@/lib/banking/session";
import { getOrBootstrapAccount } from "@/lib/banking/bootstrap";
import { getAccountForUser, getAccountsForUser, getBankingProfile, getTransactionsForUser } from "@/lib/banking/store";
import { syncUserToNovaBank } from "@/lib/banking/novabank-sync";

export async function GET(request: Request) {
  const caller = await verifyCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!(await verifyBankingSession(request, caller.uid))) {
    return NextResponse.json({ error: "Banking sign-in required." }, { status: 401 });
  }

  const profile = await getBankingProfile(caller.uid);
  if (!profile?.passwordHash) {
    return NextResponse.json({ error: "No banking account found. Sign up first." }, { status: 404 });
  }

  // Bootstrap kept as a fallback for robustness (e.g. a profile that predates
  // this account/profile split) — registration is what normally creates it.
  const { card } = await getOrBootstrapAccount(
    caller.uid,
    `${profile.firstName ?? caller.email.split("@")[0] ?? "CARDHOLDER"}`,
  );

  // Reconcile the standalone NovaBank view whenever the authoritative
  // EazyTool banking dashboard loads. This also repairs older adjustments
  // that were saved before automatic synchronization was introduced, and
  // removes any requirement to enter NovaBank through a special SSO link.
  // The operation is idempotent: NovaBank overwrites the mirrored balance
  // and transaction documents using stable identifiers.
  const sync = await syncUserToNovaBank(caller.uid);
  const syncedProfile = await getBankingProfile(caller.uid);
  const [account, allAccounts, transactions] = await Promise.all([getAccountForUser(caller.uid), getAccountsForUser(caller.uid), getTransactionsForUser(caller.uid)]);
  const accounts = allAccounts.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.createdAt.localeCompare(b.createdAt));

  return NextResponse.json({
    account,
    accounts,
    card: { ...card, cardNumber: undefined, cvv: undefined, pin: undefined },
    transactions: transactions.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    hasPin: Boolean(profile?.transactionPin),
    profile: { email: profile.email, firstName: profile.firstName, lastName: profile.lastName, photoURL: syncedProfile?.photoURL ?? "" },
    novaBankSynced: sync.ok,
    syncWarning: sync.ok ? null : sync.error,
  });
}
