import "server-only";
import { randomUUID } from "node:crypto";
import { getResendApiKey } from "./config";

/** Authentication messages must never fall back to another product or resend.dev. */
export function getEazyToolAuthEmailFrom() {
  const configured = (process.env.EMAIL_FROM_EAZYTOOL || process.env.EMAIL_FROM || "support@eazytool.app").trim();
  if (/[\r\n]/.test(configured)) throw new Error("AUTH_SENDER_INVALID");
  const match = /^[^<>]+<([^<>]+)>$/.exec(configured);
  const address = (match ? match[1] : configured).trim().toLowerCase();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(address)) throw new Error("AUTH_SENDER_INVALID");
  const domain = address.split("@")[1];
  if (domain !== "eazytool.app" && !domain.endsWith(".eazytool.app")) throw new Error("AUTH_SENDER_INVALID");
  return `EazyTool <${address}>`;
}

export function authEmailConfigured() {
  try { return Boolean(getResendApiKey() && getEazyToolAuthEmailFrom()); } catch { return false; }
}

/** No demo log, HTML persistence, automatic retries, or provider error/body logging. */
export async function sendEazyToolAuthEmail(input: { to: string; subject: string; html: string; text: string; idempotencyKey?: string }) {
  const key = getResendApiKey();
  if (!key) throw new Error("AUTH_EMAIL_UNAVAILABLE");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(12000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": input.idempotencyKey || `eazytool-auth-${randomUUID()}` },
    body: JSON.stringify({ from: getEazyToolAuthEmailFrom(), to: [input.to], subject: input.subject, html: input.html, text: input.text }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || typeof result?.id !== "string" || !result.id) throw new Error("AUTH_EMAIL_DELIVERY_FAILED");
  return { id: result.id as string, provider: "resend" as const };
}
