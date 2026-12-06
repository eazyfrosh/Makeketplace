import "server-only";
import { createHash } from "node:crypto";
import { parseTransactionEdits } from "./transaction-edit";
import type { Transaction, TransactionType } from "./types";

const types = new Set(["transfer_internal", "transfer_bank", "transfer_international", "bill_payment", "deposit", "withdrawal", "loan_disbursement", "loan_repayment", "investment", "card_payment", "interest", "currency_conversion"]);

/** Validate the authenticated connector response, never browser-supplied provenance. */
export function novaBankImportRecords(userId: string, accountId: string, value: unknown) {
  if (!value || typeof value !== "object") throw new Error("Invalid NovaBank ledger.");
  const ledger = value as Record<string, unknown>;
  if (typeof ledger.userId !== "string" || !ledger.userId || typeof ledger.accountId !== "string" || !ledger.accountId || typeof ledger.currency !== "string" || !Array.isArray(ledger.transactions)) throw new Error("Invalid NovaBank ledger.");
  const ids = new Set<string>();
  const transactions = ledger.transactions.map((item: unknown): Transaction => {
    if (!item || typeof item !== "object") throw new Error("Invalid NovaBank transaction.");
    const tx = item as Record<string, unknown>;
    if (typeof tx.id !== "string" || !tx.id || tx.id.includes("/") || tx.id.startsWith("nexova_") || ids.has(tx.id) || typeof tx.type !== "string" || !types.has(tx.type) || tx.currency !== ledger.currency || typeof tx.amount !== "number" || !Number.isFinite(tx.amount) || tx.amount <= 0 || (tx.fee !== undefined && (typeof tx.fee !== "number" || !Number.isFinite(tx.fee) || tx.fee < 0)) || typeof tx.description !== "string" || typeof tx.reference !== "string" || !tx.createdAt || !tx.status || !tx.direction) throw new Error("Invalid NovaBank transaction.");
    ids.add(tx.id);
    const fields = parseTransactionEdits({ amount: Math.round(tx.amount * 100) / 100, fee: Math.round(Number(tx.fee ?? 0) * 100) / 100, direction: tx.direction, status: tx.status, description: tx.description, reference: tx.reference, counterparty: tx.counterparty, counterpartyAccount: tx.counterpartyAccount, recipientBank: tx.recipientBank, createdAt: tx.createdAt, note: tx.note, noteType: tx.noteType });
    return {
      ...fields,
      id: `btx_novabank_${createHash("sha256").update(`${userId}\0${ledger.userId}\0${tx.id}`).digest("hex")}`,
      userId, accountId, type: tx.type as TransactionType, currency: ledger.currency as string,
      amount: fields.amount!, direction: fields.direction!, status: fields.status!, reference: fields.reference!, description: fields.description!, createdAt: fields.createdAt!,
      novaBankTransactionId: tx.id, novaBankUserId: ledger.userId as string, novaBankAccountId: ledger.accountId as string,
    };
  });
  return { currency: ledger.currency, transactions };
}

export function importedContribution(tx: Transaction) {
  if (["failed", "cancelled", "scheduled"].includes(tx.status)) return 0;
  if (tx.status === "reversed") return -Math.round((tx.fee ?? 0) * 100);
  return (tx.direction === "credit" ? 1 : -1) * Math.round(tx.amount * 100) - Math.round((tx.fee ?? 0) * 100);
}
