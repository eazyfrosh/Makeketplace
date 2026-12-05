import "server-only";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { adminDb } from "@/lib/licensing/admin-db";

export function resetRequestIp(request: Request) {
  if (process.env.VERCEL !== "1") return "shared-non-vercel";
  const candidate = (request.headers.get("x-vercel-forwarded-for") || request.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  return isIP(candidate) ? candidate : "shared-unknown-ip";
}

export async function consumePasswordResetQuota(identity: string, ip: string, purpose: "request" | "complete") {
  if (!adminDb) throw new Error("RESET_LIMITS_UNAVAILABLE");
  const db = adminDb;
  const now = Date.now();
  const windowMs = purpose === "request" ? 3600000 : 900000;
  const digest = (value: string) => createHash("sha256").update(value).digest("hex");
  const ref = (kind: string, value: string) => db.collection("authPasswordResetLimits").doc(digest(`${purpose}:${kind}:${value}`));
  const identityRef = ref("identity", identity);
  const ipRef = ref("ip", ip);
  return db.runTransaction(async transaction => {
    const person = await transaction.get(identityRef);
    const network = await transaction.get(ipRef);
    const current = (data: FirebaseFirestore.DocumentData | undefined) => data && now - Number(data.startedAt) < windowMs ? { count: Number(data.count) || 0, startedAt: Number(data.startedAt), lastAt: Number(data.lastAt) || 0 } : { count: 0, startedAt: now, lastAt: 0 };
    const userLimit = current(person.data());
    const ipLimit = current(network.data());
    if (ipLimit.count >= (purpose === "request" ? 10 : 30)) return { allowed: false, reason: "ip" as const, retryAfter: Math.max(1, Math.ceil((ipLimit.startedAt + windowMs - now) / 1000)) };
    if (userLimit.count >= (purpose === "request" ? 3 : 12) || (purpose === "request" && userLimit.count > 0 && now - userLimit.lastAt < 60000)) return { allowed: false, reason: "identity" as const, retryAfter: 60 };
    const expiresAt = new Date(now + 24 * 3600000);
    transaction.set(identityRef, { count: userLimit.count + 1, startedAt: userLimit.startedAt, lastAt: now, expiresAt });
    transaction.set(ipRef, { count: ipLimit.count + 1, startedAt: ipLimit.startedAt, lastAt: now, expiresAt });
    return { allowed: true, reason: null, retryAfter: 0 };
  });
}
