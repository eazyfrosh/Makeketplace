import "server-only";
import { adminAuth, adminDb } from "@/lib/licensing/admin-db";

/** Resolve only the authenticated EazyTool UID; never a browser-supplied email. */
export async function getBankingIdentity(userId: string) {
  if (!adminAuth || !adminDb) throw new Error("Account identity is temporarily unavailable.");
  const [user, snapshot] = await Promise.all([
    adminAuth.getUser(userId), adminDb.collection("users").doc(userId).get(),
  ]);
  if (user.disabled || !user.email) throw new Error("An active EazyTool account is required.");
  const profile = snapshot.data();
  const name = (user.displayName || (typeof profile?.name === "string" ? profile.name : "")).trim();
  if (!name) throw new Error("Add your name to your EazyTool account first.");
  const [firstName, ...rest] = name.split(/\s+/);
  return { email: user.email.trim().toLowerCase(), firstName, lastName: rest.join(" ") };
}
