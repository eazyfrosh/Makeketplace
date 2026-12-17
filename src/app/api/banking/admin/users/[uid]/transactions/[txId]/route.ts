import { NextResponse } from "next/server";
import { verifyAdminCaller } from "@/lib/licensing/verify-auth";
import { editTransactionForUser, deleteTransactionForUser } from "@/lib/banking/store";
import { parseTransactionEdits, TransactionEditError } from "@/lib/banking/transaction-edit";
import { syncEditedTransactionToNovaBank, syncDeletedTransactionToNovaBank } from "@/lib/banking/novabank-sync";

export async function PATCH(request: Request, { params }: { params: Promise<{ uid: string; txId: string }> }) {
  const admin = await verifyAdminCaller(request);
  if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  try {
    const { uid, txId } = await params;
    const edits = parseTransactionEdits(await request.json().catch(() => null));
    const transaction = await editTransactionForUser(uid, txId, edits);
    const sync = await syncEditedTransactionToNovaBank(uid);
    return NextResponse.json({ transaction, ...sync });
  } catch (error) {
    if (error instanceof TransactionEditError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[banking/admin/transaction-edit] update failed");
    return NextResponse.json({ error: "Could not update this transaction. Please reload before trying again." }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ uid: string; txId: string }> }) {
  const admin = await verifyAdminCaller(request);
  if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  try {
    const { uid, txId } = await params;
    await deleteTransactionForUser(uid, txId);
    const sync = await syncDeletedTransactionToNovaBank(uid);
    return NextResponse.json({ deletedTransactionId: txId, ...sync });
  } catch (error) {
    if (error instanceof TransactionEditError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[banking/transaction-delete] delete failed");
    return NextResponse.json({ error: "Could not delete this transaction. Refresh before trying again." }, { status: 500 });
  }
}
