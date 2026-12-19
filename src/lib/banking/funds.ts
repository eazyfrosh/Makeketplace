import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { adminDb } from "@/lib/licensing/admin-db";
import { createAccount, createTransaction, getAccountsForUser } from "./store";
import { generateReference } from "./format";
import type { Account, AccountType, Transaction } from "./types";

export class FundsError extends Error {
  constructor(message: string, public readonly status = 400) { super(message); }
}
export interface FundsInput {
  direction: "credit" | "debit";
  amount: number;
  description: string;
  accountId?: string;
  accountType?: AccountType;
}
export function parseFundsInput(value: unknown): FundsInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new FundsError("Enter the amount and reason.");
  const body = value as Record<string, unknown>;
  if (body.direction !== "credit" && body.direction !== "debit") throw new FundsError("Choose Add funds or Remove funds.");
  if (typeof body.amount !== "number" || !Number.isFinite(body.amount) || body.amount <= 0 || !Number.isSafeInteger(Math.round(body.amount * 100)) || Math.abs(body.amount * 100 - Math.round(body.amount * 100)) > 0.000001) throw new FundsError("Enter a positive amount with at most two decimal places.");
  if (typeof body.description !== "string" || !body.description.trim() || body.description.length > 2000) throw new FundsError("Enter a reason of up to 2,000 characters.");
  if (body.accountId !== undefined && (typeof body.accountId !== "string" || !body.accountId || body.accountId.length > 250 || body.accountId.includes("/"))) throw new FundsError("Choose a valid account.");
  if (body.accountType !== undefined && !["current", "savings", "fixed_deposit"].includes(body.accountType as string)) throw new FundsError("Choose a valid account type.");
  if (body.accountId !== undefined && body.accountType !== undefined) throw new FundsError("Choose one account.");
  return { direction: body.direction, amount: body.amount, description: body.description.trim(), ...(body.accountId === undefined ? {} : { accountId: body.accountId as string }), ...(body.accountType === undefined ? {} : { accountType: body.accountType as AccountType }) };
}

const memoryWrites = new Map<string, Promise<unknown>>();
/** Ownership, selected balance and its receipt are committed together. */
export async function adjustDemoFunds(userId: string, input: FundsInput) {
  const now = new Date().toISOString(), txId = `btx_${randomUUID()}`, reference = generateReference();
  const prepare = (accounts: Account[]) => {
    const primary = accounts.find(item => item.isPrimary) ?? accounts.find(item => item.type === "current");
    if (input.direction === "debit" && primary && primary.status !== "active") throw new FundsError(`Your banking account is ${primary.status}. Removing funds is unavailable.`);
    let account = input.accountId ? accounts.find(item => item.id === input.accountId) : input.accountType ? accounts.find(item => item.type === input.accountType) : accounts.find(item => item.isPrimary) ?? accounts.find(item => item.type === "current") ?? accounts[0];
    if (!account && !input.accountId && input.accountType && input.accountType !== "current" && accounts.length) {
      const id = `bacc_${userId}_${input.accountType}`;
      account = { id, userId, type: input.accountType, name: input.accountType === "savings" ? "Savings Account" : "Fixed Account", accountNumber: BigInt(`0x${createHash("sha256").update(id).digest("hex").slice(0, 14)}`).toString().slice(0, 10).padStart(10, "0"), balance: 0, currency: "USD", isPrimary: false, status: "active", createdAt: now };
    }
    if (!account || account.userId !== userId) throw new FundsError("Account not found.", 404);
    if (account.status !== "active") throw new FundsError(`This account is ${account.status}. Choose an active account.`);
    const minor = Math.round(account.balance * 100) + (input.direction === "credit" ? 1 : -1) * Math.round(input.amount * 100);
    if (!Number.isSafeInteger(minor) || minor < 0) throw new FundsError("The selected account has insufficient funds or the amount exceeds its limit.");
    const updated = { ...account, balance: minor / 100 };
    const transaction: Transaction = { id: txId, userId, accountId: account.id, type: "demo_adjustment", direction: input.direction, amount: input.amount, currency: account.currency, status: "completed", reference, description: `Demo funds — ${input.description}`, createdAt: now };
    return { account: updated, transaction };
  };
  if (adminDb) {
    const db = adminDb;
    return db.runTransaction(async write => {
      const snapshot = await write.get(db.collection("bankingAccounts").where("userId", "==", userId));
      const result = prepare(snapshot.docs.map(doc => doc.data() as Account));
      write.set(db.collection("bankingAccounts").doc(result.account.id), result.account);
      write.set(db.collection("bankingTransactions").doc(result.transaction.id), result.transaction);
      return result;
    });
  }
  const previous = memoryWrites.get(userId) ?? Promise.resolve();
  const job = previous.catch(() => {}).then(async () => {
    const result = prepare(await getAccountsForUser(userId));
    await createAccount(result.account); await createTransaction(result.transaction);
    return result;
  });
  memoryWrites.set(userId, job);
  try { return await job; } finally { if (memoryWrites.get(userId) === job) memoryWrites.delete(userId); }
}
