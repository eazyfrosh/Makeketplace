import "server-only";

import { getAccountForUser, getBankingProfile, getTransactionsForUser, importNovaBankLedger, repairStarterBankingData, saveBankingProfilePhoto } from "@/lib/banking/store";
import { parseProfilePhoto } from "@/lib/banking/profile-photo";
import type { TransactionType } from "@/lib/banking/types";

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
  const [account, transactions] = await Promise.all([
    getAccountForUser(userId),
    getTransactionsForUser(userId),
  ]);
  if (!account) return { ok: false, error: "The user's banking account could not be found." };

  try {
    const response = await fetch(`${NOVABANK_APP_URL}/api/sso/provision`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-sso-secret": sharedSecret,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        ledgerSyncVersion: 2,
        ...(profile.ownerUserId ? { bankingProfileId: profile.userId } : {}),
        email: profile.email,
        firstName: profile.firstName,
        lastName: profile.lastName,
        ...(profile.photoUpdatedAt ? { profilePhoto: { photoURL: profile.photoURL ?? "", photoUpdatedAt: profile.photoUpdatedAt } } : {}),
        balance: account.balance,
        transactions: transactions.map((transaction) => ({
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
    const data = (await response.json().catch(() => ({}))) as { token?: string; ledgerSyncVersion?: number; nativeLedger?: unknown; profilePhoto?: unknown };
    if (!response.ok || !data.token || data.ledgerSyncVersion !== 2 || !data.nativeLedger) {
      console.error("[banking/novabank-sync] provision failed", { status: response.status });
      return { ok: false, error: "NovaBank could not synchronize this account. Please refresh and try again." };
    }
    if (profile.ownerUserId && (data.nativeLedger as { userId?: unknown }).userId !== `eazytool_${profile.userId}`) throw new Error("NovaBank profile identity mismatch.");
    await importNovaBankLedger(userId, account.id, data.nativeLedger);
    const photo = parseProfilePhoto(data.profilePhoto);
    if (profile.photoUpdatedAt && (!photo || photo.photoUpdatedAt < profile.photoUpdatedAt)) {
      return { ok: false, error: "Your picture is saved in EazyTool. NovaBank must be updated before photo synchronization can finish." };
    }
    if (photo) await saveBankingProfilePhoto(userId, photo);
    return { ok: true, token: data.token };
  } catch (error) {
    console.error("[banking/novabank-sync] request failed", { code: error instanceof Error ? error.name : "UNKNOWN" });
    return { ok: false, error: "NovaBank synchronization did not finish. Refresh the Banking Platform to reconcile the latest transactions." };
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
