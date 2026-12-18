import type { Attachment } from "resend";

import { getEazyToolEmailFrom, getResendApiKey } from "@/lib/email/config";

const resendApiKey = getResendApiKey();
export const isEmailConfigured = Boolean(resendApiKey);

const FROM = getEazyToolEmailFrom();

export class EmailProviderRejectedError extends Error {
  constructor(message = "Email provider rejected the message.", public readonly code = "provider_rejected") {
    super(message);
    this.name = "EmailProviderRejectedError";
  }
}

export interface SentEmailRecord {
  id: string;
  to: string;
  subject: string;
  html: string;
  createdAt: string;
}

declare global {
  var __nexovaEmailLog: SentEmailRecord[] | undefined;
}

function demoLog(): SentEmailRecord[] {
  if (!global.__nexovaEmailLog) global.__nexovaEmailLog = [];
  return global.__nexovaEmailLog;
}

export function getRecentDemoEmails(limit = 20): SentEmailRecord[] {
  return demoLog().slice(-limit).reverse();
}

/**
 * Sends an email via Resend when EAZYTOOL_RESEND_API_KEY is configured. Otherwise logs
 * to the console and an in-memory demo log (visible in the admin console) so
 * the flow stays fully testable with zero email-provider setup, matching the
 * app's existing "demo mode" fallback pattern for payments.
 */
export async function sendEmail(params: { to: string; subject: string; html: string; text?: string; idempotencyKey?: string; from?: string; attachments?: Attachment[] }): Promise<{ id: string; provider: "resend" | "demo" }> {
  if (isEmailConfigured) {
    // Use the documented REST request so both the network call and response body
    // have a deadline. Network/5xx/concurrency failures have an unknown outcome.
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(12000),
      headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json", ...(params.idempotencyKey ? { "Idempotency-Key": params.idempotencyKey } : {}) },
      body: JSON.stringify({ from: params.from ?? FROM, to: params.to, subject: params.subject, html: params.html, text: params.text,
        attachments: params.attachments?.map(attachment => ({ path: attachment.path, filename: attachment.filename, content: Buffer.isBuffer(attachment.content) ? attachment.content.toString("base64") : attachment.content, content_id: attachment.contentId, content_type: attachment.contentType })),
      }),
    });
    const result = await response.json().catch(() => null) as { id?: unknown; name?: unknown } | null;
    if (!response.ok) {
      const code = typeof result?.name === "string" && /^[a-z_]{1,80}$/.test(result.name) ? result.name : "provider_rejected";
      if (response.status >= 400 && response.status < 500 && ![408, 409].includes(response.status)) throw new EmailProviderRejectedError("Email provider rejected the message. Check sender verification and recipient settings.", response.status === 429 ? "provider_rate_limited" : code);
      throw new Error("Email provider did not confirm the message.");
    }
    if (typeof result?.id !== "string" || !result.id) throw new Error("Email provider did not confirm the message.");
    return { id: result.id, provider: "resend" };
  }

  console.warn(
    `[email:demo] EAZYTOOL_RESEND_API_KEY not set — logging instead of sending. To: ${params.to} | Subject: ${params.subject}`,
  );
  const id = `email_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  demoLog().push({
    id,
    to: params.to,
    subject: params.subject,
    html: params.html,
    createdAt: new Date().toISOString(),
  });
  return { id, provider: "demo" };
}
