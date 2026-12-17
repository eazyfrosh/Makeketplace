import { NextResponse } from "next/server";
import { verifyCaller } from "@/lib/banking/verify-auth";
import { verifyBankingSession } from "@/lib/banking/session";
import { editTransactionForUser, deleteTransactionForUser } from "@/lib/banking/store";
import { parseTransactionEdits, TransactionEditError } from "@/lib/banking/transaction-edit";
import { syncEditedTransactionToNovaBank, syncDeletedTransactionToNovaBank } from "@/lib/banking/novabank-sync";

export async function PATCH(request: Request, { params }: { params: Promise<{ txId: string }> }) {
  const caller = await verifyCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!(await verifyBankingSession(request, caller.uid))) return NextResponse.json({ error: "Banking sign-in required." }, { status: 401 });
  try {
    const { txId } = await params;
    const edits = parseTransactionEdits(await request.json().catch(() => null));
    const transaction = await editTransactionForUser(caller.uid, txId, edits);
    const sync = await syncEditedTransactionToNovaBank(caller.uid);
    return NextResponse.json({ transaction, ...sync });
  } catch (error) {
    if (error instanceof TransactionEditError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[banking/transaction-edit] update failed");
    return NextResponse.json({ error: "Could not update this transaction. Please reload before trying again." }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ txId: string }> }) {
  const caller = await verifyCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!(await verifyBankingSession(request, caller.uid))) return NextResponse.json({ error: "Banking sign-in required." }, { status: 401 });
  try {
    const { txId } = await params;
    await deleteTransactionForUser(caller.uid, txId);
    const sync = await syncDeletedTransactionToNovaBank(caller.uid);
    return NextResponse.json({ deletedTransactionId: txId, ...sync });
  } catch (error) {
    if (error instanceof TransactionEditError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[banking/transaction-delete] delete failed");
    return NextResponse.json({ error: "Could not delete this transaction. Refresh before trying again." }, { status: 500 });
  }
}
