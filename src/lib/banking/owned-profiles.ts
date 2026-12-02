import "server-only";
import { createHash } from "node:crypto";
import { adminDb } from "@/lib/licensing/admin-db";
import { getBankingProfile } from "@/lib/banking/store";
import type { BankingProfile } from "@/lib/banking/types";

export function bankingEmailKey(ownerId: string, email: string) { return createHash("sha256").update(JSON.stringify([ownerId, email.trim().toLowerCase()])).digest("hex"); }

export async function hasOwnedBankingProfiles(ownerId: string) {
  if (!adminDb) return false;
  const profiles = await adminDb.collection("bankingProfiles").where("ownerUserId", "==", ownerId).limit(1).get();
  return !profiles.empty;
}

export async function findOwnedBankingProfile(ownerId: string, email: string) {
  if (!adminDb) throw new Error("Banking storage is temporarily unavailable.");
  const index = await adminDb.collection("bankingLoginEmails").doc(bankingEmailKey(ownerId, email)).get();
  const indexed = index.data();
  if (indexed) {
    if (indexed.ownerUserId !== ownerId || typeof indexed.profileId !== "string") return null;
    const profile = await getBankingProfile(indexed.profileId);
    return profile?.ownerUserId === ownerId && profile.email === email ? profile : null;
  }
  const legacy = await getBankingProfile(ownerId);
  return legacy?.email === email && !legacy.ownerUserId ? legacy : null;
}

export async function createOwnedBankingProfile(profile: BankingProfile) {
  if (!adminDb || !profile.email || !profile.ownerUserId) throw new Error("Banking storage is temporarily unavailable.");
  const db = adminDb;
  const index = db.collection("bankingLoginEmails").doc(bankingEmailKey(profile.ownerUserId, profile.email));
  const legacy = await getBankingProfile(profile.ownerUserId);
  if (legacy?.email === profile.email) throw new Error("This banking email is already registered. Sign in instead.");
  await db.runTransaction(async (transaction) => {
    const existing = await transaction.get(index);
    if (existing.exists) throw new Error("This banking email is already registered. Sign in instead.");
    transaction.create(index, { profileId: profile.userId, ownerUserId: profile.ownerUserId });
    transaction.create(db.collection("bankingProfiles").doc(profile.userId), profile);
  });
}
