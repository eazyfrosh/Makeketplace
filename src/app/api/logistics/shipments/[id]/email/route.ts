import { NextResponse } from "next/server";
import { z } from "zod";

import { isShipmentEmailConfigured, submitShipmentEmail, reconcileShipmentEmail } from "@/lib/logistics/email-service";
import { renderShipmentStatusEmail } from "@/lib/logistics/email-templates";
import { getTrackNovaTrackingUrl } from "@/lib/logistics/tracking-url";
import {
  getShipmentById,
  getShipmentEmails,
  getShipmentEmailNotification,
  getShipmentEmailPayload,
  getTrackingEventsForShipment,
  isLogisticsBackendDurable,
} from "@/lib/logistics/store";
import type { ShipmentEmailNotification, TrackingEvent } from "@/lib/logistics/types";
import { verifyCaller } from "@/lib/licensing/verify-auth";

export const runtime = "nodejs";
export const maxDuration = 30;
const requestIdSchema = z.string().regex(/^logemail_[A-Za-z0-9_-]{12,120}$/);
const recoverySchema = z.object({ requestId: requestIdSchema, reconcile: z.literal(true) });

const sendSchema = z.object({
  recipientEmail: z.email("Enter a valid recipient email address.").max(254),
  recipientName: z.string().trim().min(1).max(120),
  message: z.string().trim().min(1).max(2000),
  eventId: z.string().min(1).max(160).optional(),
  requestId: requestIdSchema,
  recipientConfirmed: z.literal(true),
});

function syntheticEvent(shipmentId: string, shipment: Awaited<ReturnType<typeof getShipmentById>>): TrackingEvent {
  if (!shipment) throw new Error("Shipment not found.");
  return {
    id: `current_${shipment.id}`,
    shipmentId,
    status: shipment.status,
    location: shipment.receiver.city ? `${shipment.receiver.city}, ${shipment.receiver.country}` : shipment.receiver.country,
    description: `Shipment status updated to ${shipment.status.replaceAll("_", " ")}.`,
    timestamp: shipment.updatedAt,
  };
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const caller = await verifyCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { id } = await params;
  const shipment = await getShipmentById(id);
  if (!shipment || (shipment.userId !== caller.uid && caller.role !== "admin")) return NextResponse.json({ error: "Shipment not found." }, { status: 404 });
  if (!isLogisticsBackendDurable) return NextResponse.json({ error: "Shipment email history is temporarily unavailable." }, { status: 503 });
  try {
    return NextResponse.json({ notifications: await getShipmentEmails(id, shipment.userId), emailConfigured: isShipmentEmailConfigured() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Email history could not be loaded. Please try again." }, { status: 503 });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const caller = await verifyCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in required.", notStarted: true }, { status: 401 });

  const { id } = await params;
  const shipment = await getShipmentById(id);
  if (!shipment || (shipment.userId !== caller.uid && caller.role !== "admin")) return NextResponse.json({ error: "Shipment not found.", notStarted: true }, { status: 404 });
  if (!isLogisticsBackendDurable) return NextResponse.json({ error: "Shipment email delivery is temporarily unavailable.", notStarted: true }, { status: 503 });

  const body = await request.json().catch(() => null);
  const recovery = recoverySchema.safeParse(body);
  const parsed = sendSchema.safeParse(body);
  if (!recovery.success && !parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid email details.", notStarted: true }, { status: 400 });
  const requestId = recovery.success ? recovery.data.requestId : parsed.success ? parsed.data.requestId : "";
  try {
    const existing = await getShipmentEmailNotification(requestId);
    if (existing && (existing.shipmentId !== id || existing.userId !== shipment.userId || (parsed.success && existing.recipientEmail !== parsed.data.recipientEmail.trim().toLowerCase()))) return NextResponse.json({ error: "This email request is unavailable.", notStarted: true }, { status: 409 });
    if (recovery.success && !existing) return NextResponse.json({ error: "This request has not been recorded yet. Check again shortly.", notStarted: true }, { status: 404 });
    if (existing && (existing.status !== "pending" || recovery.success || await getShipmentEmailPayload(existing.id))) {
      if (existing.status === "pending" && !isShipmentEmailConfigured()) return NextResponse.json({ error: "Shipment email delivery is not configured yet.", notStarted: true }, { status: 503 });
      return NextResponse.json(await reconcileShipmentEmail(existing));
    }
  } catch {
    return NextResponse.json({ error: "Email request status could not be checked. Please try again." }, { status: 503 });
  }
  if (!parsed.success) return NextResponse.json({ error: "Invalid email details.", notStarted: true }, { status: 400 });
  if (!isShipmentEmailConfigured()) return NextResponse.json({ error: "Shipment email delivery is not configured yet.", notStarted: true }, { status: 503 });

  const events = await getTrackingEventsForShipment(id);
  const sortedEvents = events.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const event = parsed.data.eventId ? sortedEvents.find((item) => item.id === parsed.data.eventId) : sortedEvents[0] ?? syntheticEvent(id, shipment);
  if (!event) return NextResponse.json({ error: "The selected tracking update was not found.", notStarted: true }, { status: 404 });

  const trackingUrl = getTrackNovaTrackingUrl(shipment.trackingNumber);
  const rendered = renderShipmentStatusEmail({ shipment, event, trackingUrl, recipientName: parsed.data.recipientName, message: parsed.data.message });
  const now = new Date().toISOString();
  const notification: ShipmentEmailNotification = {
    id: parsed.data.requestId,
    userId: shipment.userId,
    shipmentId: id,
    eventId: event.id,
    trackingNumber: shipment.trackingNumber,
    shipmentStatus: event.status,
    recipientEmail: parsed.data.recipientEmail.trim().toLowerCase(),
    subject: rendered.subject,
    provider: "resend",
    source: "shipment_owner",
    status: "pending",
    lastAttemptAt: now,
    createdAt: now,
    updatedAt: now,
  };

  try {
    const result = await submitShipmentEmail(notification, rendered);
    if (result.notification.status === "failed") return NextResponse.json({ error: "The email provider could not accept this message.", notification: result.notification }, { status: 502 });
    return NextResponse.json(result, { status: result.notification.status === "pending" ? 202 : result.duplicate ? 200 : 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Email could not be sent.";
    if (message === "LOGISTICS_EMAIL_RATE_LIMITED") return NextResponse.json({ error: "Too many shipment emails were sent. Please wait a few minutes and try again.", notStarted: true }, { status: 429 });
    if (message === "LOGISTICS_EMAIL_REFERENCE_CONFLICT") return NextResponse.json({ error: "This email request is unavailable.", notStarted: true }, { status: 409 });
    console.error("[logistics-email] send could not start", { notificationId: notification.id, reason: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json({ error: "The shipment email could not be started. Please try again later." }, { status: 503 });
  }
}
