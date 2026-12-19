// Mirrors src/lib/licensing/store.ts and src/lib/logistics/store.ts's exact
// Admin-SDK-or-in-memory pattern, under its own collection names. Novaofficial's
// own balance/transfer logic is tightly coupled to its own Firebase project
// (like TrackNova was) — this is a fresh backend built the same way the
// licensing system was, reusing only the parts of Novaofficial that are
// pure Node logic (crypto.ts, the rate-limit shape).
import { adminDb, isAdminDbConfigured } from "@/lib/licensing/admin-db";
import type { Account, AccountStatus, BankCard, BankingProfile, Transaction } from "@/lib/banking/types";
import { getBankingIdentity } from "@/lib/banking/identity";
import { applyTransactionEdits, transactionBalanceDelta, TransactionEditError, type TransactionEdits } from "@/lib/banking/transaction-edit";
import { importedContribution, novaBankImportRecords } from "@/lib/banking/novabank-ledger";

export const isBankingBackendDurable = isAdminDbConfigured;

const ACCOUNTS = "bankingAccounts";
const TRANSACTIONS = "bankingTransactions";
const DELETED_TRANSACTIONS = "bankingDeletedTransactions";
export type DeletedBankingTransaction = Pick<Transaction, "id" | "userId" | "accountId" | "novaBankTransactionId" | "novaBankUserId" | "novaBankAccountId"> & { deletedAt: string };
const CARDS = "bankingCards";
const PROFILES = "bankingProfiles";
const RATE_LIMITS = "bankingRateLimits";

/** Remove the former onboarding fixtures exactly once, atomically with the balance repair. */
export async function repairStarterBankingData(userId: string): Promise<void> {
  const repair = (accounts: Account[], transactions: Transaction[], deleted: DeletedBankingTransaction[]) => accounts.map((account) => {
    const ledger = transactions.filter((item) => item.accountId === account.id);
    const seeds = ledger.filter((item) => item.id.startsWith(`btx_${userId}_seed_`));
    const remaining = ledger.filter((item) => !seeds.includes(item));
    const net = seeds.reduce((sum, item) => sum + (item.direction === "credit" ? 1 : -1) * Math.round(item.amount * 100), 0);
    const balanceMinor = Math.round(account.balance * 100);
    // Earlier cleanup removed the fixtures without correcting the opening balance.
    const orphanedStarter = account.id === `bacc_${userId}` && ledger.length === 0 && balanceMinor === 304518 && !deleted.some(tx => tx.accountId === account.id);
    const nextBalance = seeds.length ? (remaining.length ? (balanceMinor - net) / 100 : 0) : orphanedStarter ? 0 : account.balance;
    return { account, seeds, nextBalance };
  });
  if (adminDb) {
    const db = adminDb;
    await db.runTransaction(async (transaction) => {
      const accounts = await transaction.get(db.collection(ACCOUNTS).where("userId", "==", userId));
      const ledger = await transaction.get(db.collection(TRANSACTIONS).where("userId", "==", userId));
      const deleted = await transaction.get(db.collection(DELETED_TRANSACTIONS).where("userId", "==", userId));
      for (const item of repair(accounts.docs.map((doc) => doc.data() as Account), ledger.docs.map((doc) => doc.data() as Transaction), deleted.docs.map(doc => doc.data() as DeletedBankingTransaction))) {
        for (const seed of item.seeds) {
          transaction.set(db.collection("bankingStarterArchive").doc(seed.id), seed);
          transaction.delete(db.collection(TRANSACTIONS).doc(seed.id));
        }
        if (item.account.balance !== item.nextBalance) {
          transaction.set(db.collection("bankingStarterArchive").doc(item.account.id), { ...item.account, repairedAt: new Date().toISOString() });
          transaction.update(db.collection(ACCOUNTS).doc(item.account.id), { balance: item.nextBalance });
        }
      }
    });
    return;
  }
  const store = demoStore();
  for (const item of repair(await getAccountsForUser(userId), await getTransactionsForUser(userId), await getDeletedTransactionsForUser(userId))) {
    for (const seed of item.seeds) store.transactions.delete(seed.id);
    store.accounts.set(item.account.id, { ...item.account, balance: item.nextBalance });
  }
}

declare global {
  var __nexovaBankingDemoStore:
    | {
        accounts: Map<string, Account>;
        transactions: Map<string, Transaction>;
        deletedTransactions?: Map<string, DeletedBankingTransaction>;
        cards: Map<string, BankCard>;
        profiles: Map<string, BankingProfile>;
        rateLimits: Map<string, { count: number; windowStart: number }>;
      }
    | undefined;
}

function demoStore() {
  if (!global.__nexovaBankingDemoStore) {
    global.__nexovaBankingDemoStore = {
      accounts: new Map(),
      transactions: new Map(),
      cards: new Map(),
      profiles: new Map(),
      rateLimits: new Map(),
    };
  }
  return global.__nexovaBankingDemoStore;
}

function deletedDemoTransactions() {
  const store = demoStore();
  return store.deletedTransactions ??= new Map();
}

export async function getDeletedTransactionsForUser(userId: string): Promise<DeletedBankingTransaction[]> {
  if (adminDb) {
    const snap = await adminDb.collection(DELETED_TRANSACTIONS).where("userId", "==", userId).get();
    return snap.docs.map(doc => doc.data() as DeletedBankingTransaction);
  }
  return [...deletedDemoTransactions().values()].filter(tx => tx.userId === userId);
}

/** Remove a receipt, retaining a minimal synchronization tombstone. Balances are unchanged. */
export async function deleteTransactionForUser(userId: string, transactionId: string): Promise<void> {
  if (!transactionId || transactionId.includes("/")) throw new TransactionEditError("Transaction not found.", 404);
  const prepare = (tx?: Transaction, deleted?: DeletedBankingTransaction) => {
    if (deleted) {
      if (deleted.userId !== userId) throw new TransactionEditError("Transaction not found.", 404);
      return null; // A repeated request must not change the ledger again.
    }
    if (!tx || tx.userId !== userId) throw new TransactionEditError("Transaction not found.", 404);
    return stripUndefined({ id: tx.id, userId, accountId: tx.accountId, deletedAt: new Date().toISOString(), novaBankTransactionId: tx.novaBankTransactionId, novaBankUserId: tx.novaBankUserId, novaBankAccountId: tx.novaBankAccountId });
  };
  if (adminDb) {
    const db = adminDb;
    await db.runTransaction(async write => {
      const ref = db.collection(TRANSACTIONS).doc(transactionId);
      const archive = db.collection(DELETED_TRANSACTIONS).doc(transactionId);
      const [current, deleted] = await Promise.all([write.get(ref), write.get(archive)]);
      const record = prepare(current.data() as Transaction | undefined, deleted.data() as DeletedBankingTransaction | undefined);
      if (record) { write.set(archive, record); write.delete(ref); }
    });
    return;
  }
  const record = prepare(demoStore().transactions.get(transactionId), deletedDemoTransactions().get(transactionId));
  if (record) { deletedDemoTransactions().set(transactionId, record); demoStore().transactions.delete(transactionId); }
}

export async function getAccountForUser(userId: string): Promise<Account | null> {
  if (adminDb) {
    const snap = await adminDb.collection(ACCOUNTS).where("userId", "==", userId).get();
    const accounts = snap.docs.map(doc => doc.data() as Account);
    return accounts.find(account => account.isPrimary) ?? accounts.find(account => account.type === "current") ?? accounts[0] ?? null;
  }
  const accounts = Array.from(demoStore().accounts.values()).filter(account => account.userId === userId);
  return accounts.find(account => account.isPrimary) ?? accounts.find(account => account.type === "current") ?? accounts[0] ?? null;
}

export async function getAccountsForUser(userId: string): Promise<Account[]> {
  if (adminDb) {
    const snap = await adminDb.collection(ACCOUNTS).where("userId", "==", userId).get();
    return snap.docs.map((doc) => doc.data() as Account);
  }
  return Array.from(demoStore().accounts.values()).filter((account) => account.userId === userId);
}

export async function getAccountById(accountId: string): Promise<Account | null> {
  if (adminDb) {
    const snap = await adminDb.collection(ACCOUNTS).doc(accountId).get();
    return snap.exists ? (snap.data() as Account) : null;
  }
  return demoStore().accounts.get(accountId) ?? null;
}

export async function createAccount(account: Account): Promise<void> {
  if (adminDb) {
    await adminDb.collection(ACCOUNTS).doc(account.id).set(account);
    return;
  }
  demoStore().accounts.set(account.id, account);
}

export async function updateAccount(account: Account): Promise<void> {
  if (adminDb) {
    await adminDb.collection(ACCOUNTS).doc(account.id).set(account);
    return;
  }
  demoStore().accounts.set(account.id, account);
}

/** Patch only status, and order connector updates without overwriting a concurrent balance change. */
export async function setBankingAccountStatus(userId: string, accountId: string, status: AccountStatus, admin = false): Promise<Account> {
  if (!["active", "frozen", "closed"].includes(status) || (!admin && status === "closed")) throw new TransactionEditError("Invalid account status.");
  const prepare = (account?: Account) => {
    if (!account || account.userId !== userId) throw new TransactionEditError("Account not found.", 404);
    if (!admin && account.status === "closed") throw new TransactionEditError("This account is closed. Contact support.");
    if (account.status === status && Number.isSafeInteger(account.statusRevision) && account.statusRevision! > 0) return account;
    return { ...account, status, statusRevision: Math.max(Date.now(), (account.statusRevision ?? 0) + 1) };
  };
  if (adminDb) {
    const db = adminDb;
    return db.runTransaction(async write => {
      const ref = db.collection(ACCOUNTS).doc(accountId);
      const account = prepare((await write.get(ref)).data() as Account | undefined);
      write.update(ref, { status: account.status, statusRevision: account.statusRevision });
      return account;
    });
  }
  const account = prepare(demoStore().accounts.get(accountId));
  demoStore().accounts.set(accountId, account);
  return account;
}

/** Status and balance must be checked in the same transaction as the outgoing debit. */
export async function commitOutgoingBankingTransfer(tx: Transaction): Promise<void> {
  const prepare = (account?: Account) => {
    if (!account || account.userId !== tx.userId) throw new TransactionEditError("Account not found.", 404);
    if (account.status !== "active") throw new TransactionEditError(`Your account is ${account.status}. Transfers are unavailable.`);
    const total = Math.round((tx.amount + (tx.fee ?? 0)) * 100);
    if (tx.direction !== "debit" || !Number.isSafeInteger(total) || total <= 0) throw new TransactionEditError("Invalid transfer amount.");
    const balance = Math.round(account.balance * 100) - total;
    if (balance < 0) throw new TransactionEditError("Insufficient balance.");
    return balance / 100;
  };
  if (adminDb) {
    const db = adminDb;
    await db.runTransaction(async write => {
      const ref = db.collection(ACCOUNTS).doc(tx.accountId);
      const balance = prepare((await write.get(ref)).data() as Account | undefined);
      write.update(ref, { balance });
      write.create(db.collection(TRANSACTIONS).doc(tx.id), stripUndefined(tx));
    });
    return;
  }
  const account = demoStore().accounts.get(tx.accountId);
  const balance = prepare(account);
  demoStore().accounts.set(tx.accountId, { ...account!, balance });
  demoStore().transactions.set(tx.id, tx);
}

export async function getCardForUser(userId: string): Promise<BankCard | null> {
  if (adminDb) {
    const snap = await adminDb.collection(CARDS).where("userId", "==", userId).limit(1).get();
    return snap.empty ? null : (snap.docs[0].data() as BankCard);
  }
  return Array.from(demoStore().cards.values()).find((c) => c.userId === userId) ?? null;
}

export async function createCard(card: BankCard): Promise<void> {
  if (adminDb) {
    await adminDb.collection(CARDS).doc(card.id).set(card);
    return;
  }
  demoStore().cards.set(card.id, card);
}

export async function updateCard(card: BankCard): Promise<void> {
  if (adminDb) {
    await adminDb.collection(CARDS).doc(card.id).set(card);
    return;
  }
  demoStore().cards.set(card.id, card);
}

export async function getTransactionsForUser(userId: string): Promise<Transaction[]> {
  if (adminDb) {
    const snap = await adminDb.collection(TRANSACTIONS).where("userId", "==", userId).get();
    return snap.docs.map((d) => d.data() as Transaction);
  }
  return Array.from(demoStore().transactions.values()).filter((t) => t.userId === userId);
}

// Firestore's set()/update() throw on any field whose value is explicitly
// undefined (as opposed to simply absent) — easy to produce by accident with
// `value ?? existing.optionalField` when neither side was ever set. Strip
// those before every write instead of relying on every caller to avoid it.
function stripUndefined<T extends object>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

export async function createTransaction(tx: Transaction): Promise<void> {
  if (adminDb) {
    await adminDb.collection(TRANSACTIONS).doc(tx.id).set(stripUndefined(tx));
    return;
  }
  demoStore().transactions.set(tx.id, tx);
}

export async function deleteTransaction(transactionId: string): Promise<void> {
  if (adminDb) {
    await adminDb.collection(TRANSACTIONS).doc(transactionId).delete();
    return;
  }
  demoStore().transactions.delete(transactionId);
}

export async function getTransactionById(transactionId: string): Promise<Transaction | null> {
  if (adminDb) {
    const snap = await adminDb.collection(TRANSACTIONS).doc(transactionId).get();
    return snap.exists ? (snap.data() as Transaction) : null;
  }
  return demoStore().transactions.get(transactionId) ?? null;
}

export async function updateTransaction(tx: Transaction): Promise<void> {
  if (adminDb) {
    await adminDb.collection(TRANSACTIONS).doc(tx.id).set(stripUndefined(tx));
    return;
  }
  demoStore().transactions.set(tx.id, tx);
}

/** Import original NovaBank records once, with their account delta in the same commit. */
export async function importNovaBankLedger(userId: string, accountId: string, ledger: unknown): Promise<number> {
  const input = novaBankImportRecords(userId, accountId, ledger);
  const prepare = (account: Account | undefined, fresh: Transaction[]) => {
    if (!account || account.userId !== userId || account.currency !== input.currency) throw new Error("Linked banking account mismatch.");
    const minor = Math.round(account.balance * 100) + fresh.reduce((sum, tx) => sum + importedContribution(tx), 0);
    if (!Number.isSafeInteger(minor)) throw new Error("Invalid imported balance.");
    return minor / 100;
  };
  let imported = 0;
  for (let offset = 0; offset < input.transactions.length; offset += 100) {
    const page = input.transactions.slice(offset, offset + 100);
    if (adminDb) {
      const db = adminDb;
      imported += await db.runTransaction(async write => {
        const accountRef = db.collection(ACCOUNTS).doc(accountId);
        const account = (await write.get(accountRef)).data() as Account | undefined;
        const snapshots = await Promise.all(page.map(tx => write.get(db.collection(TRANSACTIONS).doc(tx.id))));
        const deleted = await Promise.all(page.map(tx => write.get(db.collection(DELETED_TRANSACTIONS).doc(tx.id))));
        const fresh = page.filter((tx, index) => {
          if (deleted[index].exists) {
            const previous = deleted[index].data() as DeletedBankingTransaction;
            if (previous.userId !== userId || previous.accountId !== accountId || previous.novaBankTransactionId !== tx.novaBankTransactionId || previous.novaBankUserId !== tx.novaBankUserId || previous.novaBankAccountId !== tx.novaBankAccountId) throw new Error("Deleted transaction ownership mismatch.");
            return false;
          }
          if (!snapshots[index].exists) return true;
          const previous = snapshots[index].data() as Transaction;
          if (previous.userId !== userId || previous.novaBankTransactionId !== tx.novaBankTransactionId || previous.novaBankUserId !== tx.novaBankUserId) throw new Error("Imported transaction ownership mismatch.");
          return false;
        });
        const balance = prepare(account, fresh);
        if (fresh.length) write.update(accountRef, { balance });
        for (const tx of fresh) write.set(db.collection(TRANSACTIONS).doc(tx.id), stripUndefined(tx));
        return fresh.length;
      });
    } else {
      const store = demoStore();
      const fresh = page.filter(tx => {
        const deleted = deletedDemoTransactions().get(tx.id);
        if (deleted && (deleted.userId !== userId || deleted.accountId !== accountId || deleted.novaBankTransactionId !== tx.novaBankTransactionId || deleted.novaBankUserId !== tx.novaBankUserId || deleted.novaBankAccountId !== tx.novaBankAccountId)) throw new Error("Deleted transaction ownership mismatch.");
        return !store.transactions.has(tx.id) && !deleted;
      });
      const account = store.accounts.get(accountId);
      const balance = prepare(account, fresh);
      if (fresh.length) store.accounts.set(accountId, { ...account!, balance });
      for (const tx of fresh) store.transactions.set(tx.id, tx);
      imported += fresh.length;
    }
  }
  return imported;
}

/** Re-read the ledger and commit its balance delta atomically, including repeated/concurrent edits. */
export async function editTransactionForUser(userId: string, transactionId: string, edits: TransactionEdits): Promise<Transaction> {
  const prepare = (tx: Transaction | undefined) => {
    if (!tx || tx.userId !== userId) throw new TransactionEditError("Transaction not found.", 404);
    const updated = applyTransactionEdits(tx, edits);
    return { updated, delta: transactionBalanceDelta(tx, updated) };
  };
  const balanceAfter = (account: Account | undefined, accountId: string, delta: number) => {
    if (!account || account.userId !== userId || account.id !== accountId) throw new TransactionEditError("Account not found.", 404);
    const minor = Math.round(account.balance * 100) + delta;
    if (!Number.isSafeInteger(minor) || minor < 0) throw new TransactionEditError("This change would take the account balance negative or exceed its limit.");
    return minor / 100;
  };
  if (adminDb) {
    const db = adminDb;
    return db.runTransaction(async write => {
      const txRef = db.collection(TRANSACTIONS).doc(transactionId);
      const snapshot = await write.get(txRef);
      const { updated, delta } = prepare(snapshot.exists ? snapshot.data() as Transaction : undefined);
      if (delta) {
        const accountRef = db.collection(ACCOUNTS).doc(updated.accountId);
        const account = await write.get(accountRef);
        const balance = balanceAfter(account.exists ? account.data() as Account : undefined, updated.accountId, delta);
        write.update(accountRef, { balance });
      }
      write.set(txRef, stripUndefined(updated));
      return updated;
    });
  }
  const store = demoStore();
  const { updated, delta } = prepare(store.transactions.get(transactionId));
  if (delta) {
    const account = store.accounts.get(updated.accountId);
    const balance = balanceAfter(account, updated.accountId, delta);
    store.accounts.set(updated.accountId, { ...account!, balance });
  }
  store.transactions.set(transactionId, updated);
  return updated;
}

export async function getBankingProfile(userId: string): Promise<BankingProfile | null> {
  if (adminDb) {
    const snap = await adminDb.collection(PROFILES).doc(userId).get();
    if (!snap.exists) return null;
    const profile = snap.data() as BankingProfile;
    if (profile.ownerUserId) return profile;
    const identity = await getBankingIdentity(userId);
    if (profile.email !== identity.email || profile.firstName !== identity.firstName || profile.lastName !== identity.lastName) {
      await snap.ref.update({ ...identity, updatedAt: new Date().toISOString() });
    }
    return { ...profile, ...identity };
  }
  return demoStore().profiles.get(userId) ?? null;
}

/** Admin-only: every banking profile, for the support/admin user list. */
export async function getAllBankingProfiles(): Promise<BankingProfile[]> {
  if (adminDb) {
    const snap = await adminDb.collection(PROFILES).get();
    return snap.docs.map((d) => d.data() as BankingProfile);
  }
  return Array.from(demoStore().profiles.values());
}

/** Server-only credential lookup used by the trusted NovaBank login bridge. */
export async function findBankingProfilesByEmail(email: string): Promise<BankingProfile[]> {
  const normalized = email.trim().toLowerCase();
  if (adminDb) {
    const snap = await adminDb.collection(PROFILES).where("email", "==", normalized).limit(10).get();
    return snap.docs.map((document) => document.data() as BankingProfile);
  }
  return Array.from(demoStore().profiles.values()).filter(
    (profile) => profile.email?.trim().toLowerCase() === normalized,
  );
}

export async function setBankingProfile(profile: BankingProfile): Promise<void> {
  if (adminDb) {
    await adminDb.collection(PROFILES).doc(profile.userId).set(profile);
    return;
  }
  demoStore().profiles.set(profile.userId, profile);
}

/** Only update the photo fields; keep concurrent identity/credential edits intact. */
export async function saveBankingProfilePhoto(userId: string, photo: { photoURL: string; photoUpdatedAt: string }) {
  if (adminDb) {
    const ref = adminDb.collection(PROFILES).doc(userId);
    await adminDb.runTransaction(async (tx) => {
      const current = (await tx.get(ref)).data() as BankingProfile | undefined;
      if (!current) throw new Error("Banking profile not found.");
      if (!current.photoUpdatedAt || photo.photoUpdatedAt > current.photoUpdatedAt) tx.update(ref, photo);
    });
    return;
  }
  const current = demoStore().profiles.get(userId);
  if (!current) throw new Error("Banking profile not found.");
  if (!current.photoUpdatedAt || photo.photoUpdatedAt > current.photoUpdatedAt) demoStore().profiles.set(userId, { ...current, ...photo });
}

const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 5;

/** Fails open if the Admin SDK is unavailable — rate limiting is a side concern, not the primary security boundary (the PIN check itself is). */
export async function checkAndRecordPinAttempt(key: string): Promise<{ allowed: boolean; remaining: number }> {
  if (!adminDb) {
    const store = demoStore().rateLimits;
    const now = Date.now();
    const data = store.get(key);
    if (!data || now - data.windowStart > RATE_WINDOW_MS) {
      store.set(key, { count: 1, windowStart: now });
      return { allowed: true, remaining: RATE_MAX_ATTEMPTS - 1 };
    }
    if (data.count >= RATE_MAX_ATTEMPTS) return { allowed: false, remaining: 0 };
    data.count += 1;
    return { allowed: true, remaining: RATE_MAX_ATTEMPTS - data.count };
  }

  const ref = adminDb.collection(RATE_LIMITS).doc(key);
  const snap = await ref.get();
  const now = Date.now();
  const data = snap.data() as { count: number; windowStart: number } | undefined;

  if (!data || now - data.windowStart > RATE_WINDOW_MS) {
    await ref.set({ count: 1, windowStart: now });
    return { allowed: true, remaining: RATE_MAX_ATTEMPTS - 1 };
  }
  if (data.count >= RATE_MAX_ATTEMPTS) return { allowed: false, remaining: 0 };
  await ref.update({ count: data.count + 1 });
  return { allowed: true, remaining: RATE_MAX_ATTEMPTS - data.count - 1 };
}

export async function resetPinAttempts(key: string): Promise<void> {
  if (!adminDb) {
    demoStore().rateLimits.delete(key);
    return;
  }
  await adminDb.collection(RATE_LIMITS).doc(key).delete().catch(() => {});
}
