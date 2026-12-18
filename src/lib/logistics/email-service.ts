import "server-only";
import { createHash } from "node:crypto";

import { getEazyToolEmailFrom } from "@/lib/email/config";
import { EmailProviderRejectedError, isEmailConfigured, sendEmail } from "@/lib/email/send";
import {
  claimPendingShipmentEmailRetry,
  claimShipmentEmailSend,
  getShipmentEmailNotification,
  getShipmentEmailPayload,
  updateShipmentEmailNotification,
} from "@/lib/logistics/store";
import type { ShipmentEmailNotification, ShipmentEmailPayload, ShipmentEmailResult } from "@/lib/logistics/types";
import { TRACKNOVA_EMAIL_LOGO_URL, type renderShipmentStatusEmail } from "@/lib/logistics/email-templates";

const TRACKNOVA_EMAIL_LOGO_CID = "tracknova-email-logo";

export function prepareShipmentEmailForDelivery(html: string) {
  if (!html.includes(TRACKNOVA_EMAIL_LOGO_URL)) return { html, attachments: [] };
  return {
    html: html.replaceAll(TRACKNOVA_EMAIL_LOGO_URL, `cid:${TRACKNOVA_EMAIL_LOGO_CID}`),
    attachments: [{
      path: TRACKNOVA_EMAIL_LOGO_URL,
      filename: "tracknova-logo.png",
      contentId: TRACKNOVA_EMAIL_LOGO_CID,
      contentType: "image/png",
    }],
  };
}

export function shipmentEmailSender() {
  return process.env.LOGISTICS_EMAIL_FROM?.trim() || getEazyToolEmailFrom().trim() || null;
}

export function isShipmentEmailConfigured() {
  return isEmailConfigured && Boolean(shipmentEmailSender());
}

type RenderedEmail = ReturnType<typeof renderShipmentStatusEmail>;

function fingerprint(payload: ShipmentEmailPayload) {
  // Firestore may return map keys in a different order. Rebuild the original
  // schema order, including attachment keys, before checking a saved payload.
  return createHash("sha256").update(JSON.stringify({ from: payload.from, to: payload.to, subject: payload.subject, html: payload.html, text: payload.text,
    attachments: payload.attachments.map(attachment => ({ path: attachment.path, filename: attachment.filename, contentId: attachment.contentId, contentType: attachment.contentType })),
  })).digest("hex");
}

const waiting = (notification: ShipmentEmailNotification, duplicate: boolean): ShipmentEmailResult => ({ notification, duplicate, recovery: { state: "wait", retryAfterSeconds: 30, message: "The provider has not confirmed this request yet. Wait 30 seconds, then check the same request." } });
const review = (notification: ShipmentEmailNotification): ShipmentEmailResult => ({ notification, duplicate: true, recovery: { state: "review", message: "This request needs support review before another email can be sent safely. Give support the request ID shown below." } });

export async function submitShipmentEmail(
  notification: ShipmentEmailNotification,
  rendered: RenderedEmail,
  options?: { limitKey?: string; maximum?: number },
): Promise<ShipmentEmailResult> {
  const from = shipmentEmailSender();
  const delivery = prepareShipmentEmailForDelivery(rendered.html);
  const payload: ShipmentEmailPayload = { from: from ?? "", to: notification.recipientEmail, subject: rendered.subject, html: delivery.html, text: rendered.text, attachments: delivery.attachments };
  const payloadFingerprint = fingerprint(payload);
  const prepared = { ...notification, payloadFingerprint };
  const claim = await claimShipmentEmailSend(prepared, options, payload);
  const duplicate = claim === "duplicate";
  if (claim === "duplicate") {
    const existing = await getShipmentEmailNotification(notification.id);
    if (!existing || existing.userId !== notification.userId || existing.shipmentId !== notification.shipmentId ||
      existing.recipientEmail !== notification.recipientEmail || existing.eventId !== notification.eventId) {
      throw new Error("LOGISTICS_EMAIL_REFERENCE_CONFLICT");
    }
    return reconcileShipmentEmail(existing, payload);
  }
  return deliver(prepared, payload, duplicate);
}

/** Replay only an immutable original payload, inside the provider's deduplication window. */
export async function reconcileShipmentEmail(current: ShipmentEmailNotification, candidate?: ShipmentEmailPayload): Promise<ShipmentEmailResult> {
  if (current.status !== "pending") return { notification: current, duplicate: true };
  const age = Date.now() - Date.parse(current.createdAt);
  if (!Number.isFinite(age) || age < 0 || age >= 23 * 60 * 60 * 1000) return review(current);
  const saved = await getShipmentEmailPayload(current.id);
  const payload = saved ?? candidate;
  // Legacy requests can be recovered only when the reconstructed payload is byte-identical.
  if (!payload || payload.to !== current.recipientEmail || fingerprint(payload) !== current.payloadFingerprint) return review(current);
  if (!await claimPendingShipmentEmailRetry(current.id)) return waiting(current, true);
  return deliver(current, payload, true);
}

async function deliver(current: ShipmentEmailNotification, payload: ShipmentEmailPayload, duplicate: boolean): Promise<ShipmentEmailResult> {
  let result: Awaited<ReturnType<typeof sendEmail>>;
  try {
    result = await sendEmail({
      to: current.recipientEmail,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
      attachments: payload.attachments,
      idempotencyKey: current.id,
      from: payload.from,
    });
  } catch (error) {
    if (error instanceof EmailProviderRejectedError && !duplicate) {
      const errorMessage = ["provider_rate_limited", "daily_quota_exceeded", "monthly_quota_exceeded"].includes(error.code)
        ? "The email provider has reached its sending limit. Please try later or contact support."
        : ["invalid_api_key", "missing_api_key", "restricted_api_key", "invalid_access"].includes(error.code)
          ? "Email sending needs an administrator to check the provider API credentials and permissions."
          : "The email provider rejected this message. Check the recipient or ask support to verify the sender configuration.";
      const failed: ShipmentEmailNotification = {
        ...current, status: "failed", errorMessage, errorCode: error.code, updatedAt: new Date().toISOString(),
      };
      console.error("[logistics-email] provider rejected request", { notificationId: current.id, code: error.code });
      await updateShipmentEmailNotification(failed).catch(() => undefined);
      return { notification: failed, duplicate: false };
    }
    // A timeout can happen after the provider accepted a request. Keep the
    // idempotency claim pending instead of inviting an unsafe second send.
    console.error("[logistics-email] provider outcome uncertain", { notificationId: current.id, reason: error instanceof Error ? error.name : "unknown" });
    if (error instanceof EmailProviderRejectedError) return review(current);
    return waiting(current, duplicate);
  }

  const accepted: ShipmentEmailNotification = {
    ...current, providerMessageId: result.id, status: "accepted", updatedAt: new Date().toISOString(),
  };
  try {
    await updateShipmentEmailNotification(accepted);
    return { notification: accepted, duplicate };
  } catch (error) {
    // Resend accepted the email. A failed status write must not trigger a
    // second delivery or mark the accepted message as rejected.
    console.error("[logistics-email] accepted status could not be saved", { notificationId: current.id, reason: error instanceof Error ? error.name : "unknown" });
    // The provider's message ID is positive confirmation even when saving local
    // history failed. Recovery can later persist it using the original key.
    return { notification: accepted, duplicate };
  }
}
