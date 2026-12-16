import { NextResponse } from "next/server";
import { verifyCaller } from "@/lib/banking/verify-auth";
import { verifyBankingSession } from "@/lib/banking/session";
import { adjustDemoFunds, FundsError, parseFundsInput } from "@/lib/banking/funds";
import { syncUserToNovaBank } from "@/lib/banking/novabank-sync";

/** Only the authenticated, owned banking profile can adjust its demo balances. */
export async function POST(request: Request) {
  const caller = await verifyCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!(await verifyBankingSession(request, caller.uid))) return NextResponse.json({ error: "Banking sign-in required." }, { status: 401 });
  let saved;
  try {
    saved = await adjustDemoFunds(caller.uid, parseFundsInput(await request.json().catch(() => null)));
  } catch (error) {
    if (error instanceof FundsError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[banking/adjust-balance] save failed");
    return NextResponse.json({ error: "The balance change could not be confirmed. Refresh your account before trying again." }, { status: 500 });
  }
  // A display sync failure must never invite a retry of the committed adjustment.
  const sync = await syncUserToNovaBank(caller.uid).catch(() => ({ ok: false as const, error: "Demo funds are saved. NovaBank synchronization is pending; refresh to retry synchronization." }));
  return NextResponse.json({ account: saved.account, balance: saved.account.balance, transaction: saved.transaction, novaBankSynced: sync.ok, syncWarning: sync.ok ? null : sync.error });
}
