import "server-only";
import { adminDb } from "@/lib/licensing/admin-db";
import { verifySecret } from "@/lib/banking/crypto";
import { bankingCredentialStorageConfigured, encryptBankingPassword, type EncryptedBankingPassword } from "./credential-crypto";
import type { BankingProfile } from "./types";

const COLLECTION = "bankingCredentialVault";

export async function getSavedBankingPassword(profileId: string): Promise<EncryptedBankingPassword | null> {
  if (!adminDb) return null;
  const snapshot = await adminDb.collection(COLLECTION).doc(profileId).get();
  return snapshot.exists ? snapshot.data()?.encryptedPassword as EncryptedBankingPassword : null;
}

/** Called only after successful banking authentication. Failure never breaks sign-in. */
export async function saveVerifiedBankingPassword(profile: BankingProfile, password: string): Promise<boolean> {
  try {
    if (!adminDb || !bankingCredentialStorageConfigured() || !profile.passwordHash || !verifySecret(password, profile.passwordHash)) return false;
    const encryptedPassword = encryptBankingPassword(profile, password);
    await adminDb.collection(COLLECTION).doc(profile.userId).set({ encryptedPassword, updatedAt: new Date().toISOString() });
    return true;
  } catch {
    // Do not log password material, encrypted payloads, provider responses or request bodies.
    return false;
  }
}
