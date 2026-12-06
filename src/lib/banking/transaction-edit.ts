import type { Transaction, TransactionNoteType, TransactionStatus } from "./types";

export const TRANSACTION_NOTE_MAX_LENGTH = 2000;

export interface TransactionEdits {
  description?: string;
  counterparty?: string;
  counterpartyAccount?: string;
  recipientBank?: string;
  reference?: string;
  status?: TransactionStatus;
  amount?: number;
  direction?: "credit" | "debit";
  fee?: number;
  createdAt?: string;
  note?: string;
  noteType?: TransactionNoteType;
}

export class TransactionEditError extends Error {
  constructor(message: string, public readonly status = 400) { super(message); }
}

function money(value: unknown, positive: boolean, label: string) {
  if (typeof value !== "number" || !Number.isFinite(value) || (positive ? value <= 0 : value < 0) ||
      !Number.isSafeInteger(Math.round(value * 100)) || Math.abs(value * 100 - Math.round(value * 100)) > 0.000001) {
    throw new TransactionEditError(`${label} must be ${positive ? "positive" : "zero or positive"}, with at most two decimal places.`);
  }
  return value;
}

/** Accept only explicitly supplied, validated fields; never accept an account or user ID. */
export function parseTransactionEdits(value: unknown): TransactionEdits {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TransactionEditError("Invalid request body.");
  const body = value as Record<string, unknown>;
  const edits: TransactionEdits = {};
  for (const field of ["description", "counterparty", "counterpartyAccount", "recipientBank", "reference"] as const) {
    if (body[field] === undefined) continue;
    if (typeof body[field] !== "string") throw new TransactionEditError(`Invalid ${field}.`);
    edits[field] = body[field].trim();
  }
  if (body.amount !== undefined) edits.amount = money(body.amount, true, "Amount");
  if (body.fee !== undefined) edits.fee = money(body.fee, false, "Fee");
  if (body.note !== undefined) {
    if (typeof body.note !== "string" || body.note.length > TRANSACTION_NOTE_MAX_LENGTH) throw new TransactionEditError(`Note or warning must be text of at most ${TRANSACTION_NOTE_MAX_LENGTH} characters.`);
    edits.note = body.note.replace(/\r\n?/g, "\n").trim();
  }
  if (body.noteType !== undefined) {
    if (body.noteType !== "note" && body.noteType !== "warning") throw new TransactionEditError("Choose Note or Warning.");
    edits.noteType = body.noteType;
  }
  if (body.status !== undefined) {
    if (!["pending", "completed", "failed", "cancelled", "scheduled", "reversed"].includes(body.status as string)) throw new TransactionEditError("Invalid status.");
    edits.status = body.status as TransactionStatus;
  }
  if (body.direction !== undefined) {
    if (body.direction !== "credit" && body.direction !== "debit") throw new TransactionEditError("Invalid direction.");
    edits.direction = body.direction;
  }
  if (body.createdAt !== undefined) {
    // The editor converts local date/time to canonical UTC before sending it.
    if (typeof body.createdAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(body.createdAt) ||
        !Number.isFinite(Date.parse(body.createdAt)) || new Date(body.createdAt).toISOString() !== body.createdAt) {
      throw new TransactionEditError("Enter a valid transaction date and time.");
    }
    edits.createdAt = body.createdAt;
  }
  return edits;
}

export function applyTransactionEdits(transaction: Transaction, edits: TransactionEdits): Transaction {
  return { ...transaction, ...edits, description: edits.description || transaction.description, reference: edits.reference || transaction.reference };
}

/** Fees are charges in either direction, matching transfer creation's amount + fee deduction. */
export function transactionBalanceDelta(previous: Transaction, updated: Transaction) {
  const contribution = (tx: Transaction) => {
    if (tx.novaBankTransactionId && ["failed", "cancelled", "scheduled"].includes(tx.status)) return 0;
    if (tx.novaBankTransactionId && tx.status === "reversed") return -Math.round((tx.fee ?? 0) * 100);
    return (tx.direction === "credit" ? 1 : -1) * Math.round(tx.amount * 100) - Math.round((tx.fee ?? 0) * 100);
  };
  const delta = contribution(updated) - contribution(previous);
  if (!Number.isSafeInteger(delta)) throw new TransactionEditError("The transaction amount is too large.");
  return delta;
}

export function transactionDateFields(createdAt: string) {
  const date = new Date(createdAt);
  if (!Number.isFinite(date.getTime())) return { date: "", time: "" };
  const pad = (part: number) => String(part).padStart(2, "0");
  return {
    date: `${String(date.getFullYear()).padStart(4, "0")}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
  };
}

export function transactionTimestamp(date: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}(:\d{2})?$/.test(time) || date.startsWith("0000-")) throw new TransactionEditError("Enter a valid date and time.");
  const parsed = new Date(`${date}T${time.length === 5 ? `${time}:00` : time}`);
  if (!Number.isFinite(parsed.getTime())) throw new TransactionEditError("Enter a valid date and time.");
  const fields = transactionDateFields(parsed.toISOString());
  if (fields.date !== date || fields.time !== (time.length === 5 ? `${time}:00` : time)) throw new TransactionEditError("This date or time does not exist in your timezone. Choose another time.");
  return parsed.toISOString();
}
