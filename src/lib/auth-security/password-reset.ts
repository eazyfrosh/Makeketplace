import "server-only";
import { adminAuth, isAdminDbConfigured } from "@/lib/licensing/admin-db";
import { buildEazyToolResetLink } from "@/lib/auth/password-reset-links";
import { authEmailConfigured, sendEazyToolAuthEmail } from "@/lib/email/auth-email";
import { renderPasswordResetEmail } from "@/lib/email/password-reset-template";

export function passwordResetBackendConfigured() {
  return Boolean(isAdminDbConfigured && adminAuth && (process.env.FIREBASE_AUTH_WEB_API_KEY || process.env.NEXT_PUBLIC_FIREBASE_API_KEY) && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID === process.env.FIREBASE_ADMIN_PROJECT_ID);
}

export function passwordResetRequestConfigured() { return passwordResetBackendConfigured() && authEmailConfigured(); }

export async function deliverPasswordReset(email: string) {
  if (!adminAuth) return;
  try {
    const generated = await adminAuth.generatePasswordResetLink(email);
    const message = renderPasswordResetEmail(buildEazyToolResetLink(generated));
    await sendEazyToolAuthEmail({ to: email, ...message });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === "auth/user-not-found" || code === "auth/user-disabled") return;
    console.error("[auth/password-reset]", { code: "RESET_EMAIL_FAILED" });
  }
}

export class ResetActionError extends Error {
  constructor(public readonly kind: "invalid" | "weak" | "unavailable" | "uncertain") { super(kind); }
}

/** Firebase's documented resetPassword endpoint verifies or atomically consumes its one-time code. */
export async function applyFirebasePasswordReset(code: string, password?: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:resetPassword?key=${encodeURIComponent(process.env.FIREBASE_AUTH_WEB_API_KEY || process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "")}`, {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(12000), headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oobCode: code, ...(password !== undefined ? { newPassword: password } : {}) }),
    });
  } catch { throw new ResetActionError(password === undefined ? "unavailable" : "uncertain"); }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const errorCode = typeof result?.error?.message === "string" ? result.error.message.split(" : ")[0] : "";
    if (["INVALID_OOB_CODE", "EXPIRED_OOB_CODE", "USER_DISABLED", "EMAIL_NOT_FOUND"].includes(errorCode)) throw new ResetActionError("invalid");
    if (errorCode.startsWith("WEAK_PASSWORD") || errorCode === "PASSWORD_DOES_NOT_MEET_REQUIREMENTS") throw new ResetActionError("weak");
    throw new ResetActionError(response.status >= 500 && password !== undefined ? "uncertain" : "unavailable");
  }
  if (result?.requestType !== "PASSWORD_RESET" || typeof result.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)) throw new ResetActionError(password === undefined ? "unavailable" : "uncertain");
  return result.email;
}

export async function deliverPasswordChangedNotice(email: string) {
  try { await sendEazyToolAuthEmail({ to: email, ...renderPasswordResetEmail() }); }
  catch { console.error("[auth/password-reset]", { code: "PASSWORD_CHANGED_NOTICE_FAILED" }); }
}
