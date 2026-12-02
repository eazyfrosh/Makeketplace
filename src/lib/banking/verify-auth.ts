import "server-only";
import { verifyCaller as verifyOwner } from "@/lib/licensing/verify-auth";
import { readBankingSession } from "@/lib/banking/session";
import { getBankingProfile } from "@/lib/banking/store";

/** Every banking data route resolves the active profile only after checking its EazyTool owner. */
export async function verifyCaller(request: Request) {
  const owner = await verifyOwner(request);
  if (!owner) return null;
  const session = await readBankingSession(request);
  if (!session || session.ownerUserId !== owner.uid) return null;
  const profile = await getBankingProfile(session.profileId);
  if (!profile || (profile.ownerUserId ?? profile.userId) !== owner.uid) return null;
  return { ...owner, uid: profile.userId, email: profile.email ?? "" };
}
