import { generateAccountNumber } from "@/lib/banking/format";
import {
  createAccount,
  createCard,
  deleteTransaction,
  getAccountForUser,
  getCardForUser,
  getTransactionsForUser,
} from "@/lib/banking/store";
import type { Account, BankCard, Transaction } from "@/lib/banking/types";

function randomCardNumber() {
  return `4${Math.floor(100000000000000 + Math.random() * 899999999999999)}`;
}

function randomCvv() {
  return String(Math.floor(100 + Math.random() * 899));
}

export async function createEmptyAccount(
  userId: string,
  cardholderName: string,
  name: string,
  isPrimary: boolean,
): Promise<{ account: Account; card: BankCard }> {
  const now = new Date();
  const accountId = `bacc_${userId}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const account: Account = {
    id: accountId,
    userId,
    type: "current",
    name,
    accountNumber: generateAccountNumber(),
    balance: 0,
    currency: "USD",
    isPrimary,
    status: "active",
    createdAt: now.toISOString(),
  };
  const card: BankCard = {
    id: `bcard_${accountId}`,
    userId,
    accountId,
    type: "virtual",
    network: "visa",
    cardholderName: cardholderName.toUpperCase(),
    cardNumber: randomCardNumber(),
    expiryMonth: "12",
    expiryYear: String(now.getFullYear() + 4),
    cvv: randomCvv(),
    pin: "1234",
    status: "active",
    dailyLimit: 2000,
    monthlyLimit: 20000,
    color: "from-indigo-600 to-violet-600",
    createdAt: now.toISOString(),
  };
  await createAccount(account);
  await createCard(card);
  return { account, card };
}

/**
 * Creates a new licensee's starting state on first visit: one empty current
 * account and one virtual card. New accounts must not receive a signup bonus,
 * seed transactions, or any other opening balance. Idempotent: a second call
 * for a user who already has an account is a no-op.
 */
export async function getOrBootstrapAccount(
  userId: string,
  cardholderName: string,
): Promise<{ account: Account; card: BankCard; transactions: Transaction[] }> {
  const existing = await getAccountForUser(userId);
  if (existing) {
    const [card, transactions] = await Promise.all([
      getCardForUser(userId),
      getTransactionsForUser(userId),
    ]);
    // Remove only the transactions created by the former signup bootstrap.
    // User-created deposits, transfers, and payments must remain untouched.
    const legacySeedTransactions = transactions.filter((transaction) =>
      transaction.id.startsWith(`btx_${userId}_seed_`),
    );
    if (legacySeedTransactions.length > 0) {
      await Promise.all(legacySeedTransactions.map((transaction) => deleteTransaction(transaction.id)));
    }
    return {
      account: existing,
      card: card!,
      transactions: transactions.filter((transaction) => !legacySeedTransactions.includes(transaction)),
    };
  }

  const { account, card } = await createEmptyAccount(userId, cardholderName, "Current Account", true);

  return { account, card, transactions: [] };
}
