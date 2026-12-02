import "server-only";
import { verifySecret } from "@/lib/banking/crypto";

export async function verifyBankingLogin(input: { uid: string; email: string; password: string; passwordHash: string }) {
  if (verifySecret(input.password, input.passwordHash)) return true;
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) return false;
  try {
    const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ email: input.email, password: input.password, returnSecureToken: true }),
    });
    if (!response.ok) return false;
    const result = await response.json();
    return result.localId === input.uid && typeof result.email === "string" && result.email.toLowerCase() === input.email;
  } catch { return false; }
}
