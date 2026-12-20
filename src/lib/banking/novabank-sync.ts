import "server-only";

import { getAccountForUser, getAccountsForUser, getBankingProfile, getTransactionsForUser, getDeletedTransactionsForUser, importNovaBankLedger, repairStarterBankingData, saveBankingProfilePhoto } from "@/lib/banking/store";
import { parseProfilePhoto } from "@/lib/banking/profile-photo";
import type { Account, TransactionType } from "@/lib/banking/types";

const NOVABANK_APP_URL = "https://novabankofficial.app";

function toNovabankType(type: TransactionType, direction: "credit" | "debit"): string {
  if (type === "admin_adjustment" || type === "demo_adjustment") {
    return direction === "credit" ? "deposit" : "withdrawal";
  }
  return type;
}

export type NovaBankSyncResult =
  | { ok: true; token: string }
  | { ok: false; error: string };

/**
 * Copies the authoritative EazyTool banking balance and ledger to the
 * corresponding NovaBank identity. The target identity is resolved from the
 * server-side banking profile; callers cannot supply an email or NovaBank UID.
 */
export async function syncUserToNovaBank(userId: string): Promise<NovaBankSyncResult> {
  const sharedSecret = process.env.NOVABANK_SSO_SHARED_SECRET;
  if (!sharedSecret) return { ok: false, error: "NovaBank synchronization is not configured." };

  const profile = await getBankingProfile(userId);
  if (!profile?.email || !profile.firstName) {
    return { ok: false, error: "The user must complete Banking Platform sign-up first." };
  }

  await repairStarterBankingData(userId);
  const [account, accounts, transactions] = await Promise.all([
    getAccountForUser(userId),
    getAccountsForUser(userId),
    getTransactionsForUser(userId),
  ]);
  const deletedTransactions = await getDeletedTransactionsForUser(userId);
  if (!account) return { ok: false, error: "The user's banking account could not be found." };

  try {
    const syncAccount = async (target: Account, primary: boolean) => {
      // Untouched legacy active accounts must not unfreeze a NovaBank-admin freeze.
      const accountStatus = target.statusRevision !== undefined || (target.status !== undefined && target.status !== "active")
        ? { status: target.status ?? "active", revision: target.statusRevision ?? 0 } : undefined;
      const deleted = deletedTransactions.filter(tx => tx.accountId === target.id).map(tx => ({ id: tx.id, novaBankTransactionId: tx.novaBankTransactionId, novaBankUserId: tx.novaBankUserId, novaBankAccountId: tx.novaBankAccountId }));
      const response = await fetch(`${NOVABANK_APP_URL}/api/sso/provision`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-sso-secret": sharedSecret,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          ledgerSyncVersion: primary ? 2 : 3,
          supportProfileId: profile.userId,
          ...(accountStatus ? { accountStatus } : {}),
          ...(deleted.length ? { deletedTransactions: deleted } : {}),
          ...(!primary ? { ledgerAccount: { id: target.id, type: target.type, name: target.name, currency: target.currency, isPrimary: false } } : {}),
          ...(profile.ownerUserId ? { bankingProfileId: profile.userId } : {}),
          email: profile.email,
          firstName: profile.firstName,
          lastName: profile.lastName,
          ...(profile.photoUpdatedAt ? { profilePhoto: { photoURL: profile.photoURL ?? "", photoUpdatedAt: profile.photoUpdatedAt } } : {}),
          balance: target.balance,
          transactions: transactions.filter(transaction => transaction.accountId === target.id).map((transaction) => ({
            id: transaction.id,
            type: toNovabankType(transaction.type, transaction.direction),
            direction: transaction.direction,
            amount: transaction.amount,
            currency: transaction.currency,
            status: transaction.status,
            reference: transaction.reference,
            description: transaction.description,
            counterparty: transaction.counterparty,
            counterpartyAccount: transaction.counterpartyAccount,
            recipientBank: transaction.recipientBank,
            fee: transaction.fee,
            note: transaction.note ?? "",
            noteType: transaction.noteType ?? "note",
            createdAt: transaction.createdAt,
            novaBankTransactionId: transaction.novaBankTransactionId,
            novaBankUserId: transaction.novaBankUserId,
            novaBankAccountId: transaction.novaBankAccountId,
          })),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { token?: string; accountStatus?: { status?: string; revision?: number }; deletedTransactionIds?: string[]; ledgerSyncVersion?: number; linkedAccountId?: string; nativeLedger?: unknown; profilePhoto?: unknown };
      if (!response.ok || !data.token || data.ledgerSyncVersion !== (primary ? 2 : 3) || !data.nativeLedger || (!primary && data.linkedAccountId !== target.id)) {
        console.error("[banking/novabank-sync] provision failed", { status: response.status });
        throw new Error("NovaBank account synchronization was not acknowledged.");
      }
      if (accountStatus && (data.accountStatus?.status !== accountStatus.status || data.accountStatus.revision !== accountStatus.revision)) throw new Error("NovaBank account status was not acknowledged.");
      if (deleted.length && (!Array.isArray(data.deletedTransactionIds) || deleted.some(tx => !data.deletedTransactionIds!.includes(tx.id)))) throw new Error("NovaBank deletion synchronization was not acknowledged.");
      if (profile.ownerUserId && (data.nativeLedger as { userId?: unknown }).userId !== `eazytool_${profile.userId}`) throw new Error("NovaBank profile identity mismatch.");
      await importNovaBankLedger(userId, target.id, data.nativeLedger);
      const photo = parseProfilePhoto(data.profilePhoto);
      if (profile.photoUpdatedAt && (!photo || photo.photoUpdatedAt < profile.photoUpdatedAt)) {
        throw new Error("NovaBank photo synchronization is pending.");
      }
      if (photo) await saveBankingProfilePhoto(userId, photo);
      return data.token;
    };
    const token = await syncAccount(account, true);
    const secondary = accounts.filter(item => item.id !== account.id);
    for (let offset = 0; offset < secondary.length; offset += 4) {
      await Promise.all(secondary.slice(offset, offset + 4).map(item => syncAccount(item, false)));
    }
    return { ok: true, token };
  } catch (error) {
    console.error("[banking/novabank-sync] request failed", { code: error instanceof Error ? error.name : "UNKNOWN" });
    return { ok: false, error: "NovaBank synchronization did not finish. Refresh the Banking Platform to reconcile the latest transactions." };
  }
}

export async function syncAccountStatusToNovaBank(userId: string) {
  try {
    const result = await syncUserToNovaBank(userId);
    return { novaBankSynced: result.ok, syncWarning: result.ok ? null : "Status saved in EazyTool, but NovaBank has not confirmed the change. Refresh this page to retry synchronization." };
  } catch {
    return { novaBankSynced: false, syncWarning: "Status saved in EazyTool. NovaBank synchronization is pending; refresh this page to retry." };
  }
}

export function novaBankRedirectUrl(token: string) {
  return `${NOVABANK_APP_URL}/sso?token=${encodeURIComponent(token)}`;
}

/** A display-sync failure must never turn a committed edit into a failed ledger write. */
export async function syncEditedTransactionToNovaBank(userId: string) {
  const warning = "Transaction saved in EazyTool, but NovaBank could not be updated. Reopen the Banking Platform to retry synchronization.";
  try {
    const sync = await syncUserToNovaBank(userId);
    return { novaBankSynced: sync.ok, syncWarning: sync.ok ? null : warning };
  } catch {
    console.error("[banking/novabank-sync] edited transaction sync failed");
    return { novaBankSynced: false, syncWarning: warning };
  }
}

export async function syncDeletedTransactionToNovaBank(userId: string) {
  const warning = "Deleted in EazyTool. NovaBank synchronization is pending; reopen the Banking Platform to retry.";
  try {
    const sync = await syncUserToNovaBank(userId);
    return { novaBankSynced: sync.ok, syncWarning: sync.ok ? null : warning };
  } catch {
    return { novaBankSynced: false, syncWarning: warning };
  }
}
