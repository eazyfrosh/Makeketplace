"use client";

import { getAuthHeaders } from "@/lib/licensing/client-auth";
import { prepareShipmentContentImage } from "@/lib/logistics/client-image";
import type { Shipment, ShipmentEmailNotification, ShipmentEmailResult, ShipmentMessage, TrackingEvent } from "@/lib/logistics/types";
import type { ShipmentFormValues } from "@/lib/logistics/validation";

export class LogisticsEmailRequestError extends Error {
  constructor(message: string, public readonly notStarted = false, public readonly notification?: ShipmentEmailNotification) { super(message); }
}

async function api<T>(path: string, init?: RequestInit, timeoutMs?: number): Promise<T> {
  const controller = timeoutMs ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const work = async () => {
  const headers = await getAuthHeaders();
  if (controller?.signal.aborted) throw new LogisticsEmailRequestError("The email request timed out. Check its status before sending again.");
  const res = await fetch(path, {
    ...init,
    ...(controller ? { signal: controller.signal } : {}),
    headers: { "Content-Type": "application/json", ...headers, ...(init?.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (timeoutMs) throw new LogisticsEmailRequestError(data.error ?? "Email request failed. Please try again.", data.notStarted === true, data.notification);
    throw new Error(data.error ?? "Request failed");
  }
  return data as T;
  };
  if (!timeoutMs) return work();
  try {
    return await Promise.race([work(), new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => { controller!.abort(); reject(new LogisticsEmailRequestError("The email request timed out. Check its status before sending again.")); }, timeoutMs);
    })]);
  } finally { clearTimeout(timer); }
}

export function createShipment(values: ShipmentFormValues): Promise<{ shipment: Shipment }> {
  return api("/api/logistics/shipments", { method: "POST", body: JSON.stringify(values) });
}

export async function uploadShipmentContentImage(file: File): Promise<{ url: string }> {
  const prepared = await prepareShipmentContentImage(file);
  const headers = await getAuthHeaders();
  const form = new FormData();
  form.set("file", prepared);
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 25_000);
  try {
    const response = await fetch("/api/logistics/content-image", { method: "POST", headers, body: form, signal: controller.signal });
    const data = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
    if (controller.signal.aborted) throw new Error("The image upload timed out. Please try again.");
    if (!response.ok || typeof data.url !== "string" || !data.url) throw new Error(data.error ?? (response.status === 413 ? "This picture is too large to upload. Please choose a smaller image." : "The package image could not be uploaded. Please try again."));
    return { url: data.url };
  } catch (error) {
    if (controller.signal.aborted) throw new Error("The image upload timed out. Please try again.");
    if (error instanceof TypeError) throw new Error("The image could not be uploaded. Check your connection and try again.");
    throw error;
  } finally { window.clearTimeout(timeout); }
}

export function getMyShipments(): Promise<{ shipments: Shipment[] }> {
  return api("/api/logistics/shipments");
}

export function getShipment(id: string): Promise<{ shipment: Shipment; events: TrackingEvent[] }> {
  return api(`/api/logistics/shipments/${id}`);
}

export function updateShipment(id: string, values: ShipmentFormValues): Promise<{ shipment: Shipment }> {
  return api(`/api/logistics/shipments/${id}`, { method: "PATCH", body: JSON.stringify(values) });
}

export function addTrackingEvent(
  id: string,
  event: { status: string; location: string; description: string; notes?: string }
): Promise<{ event: TrackingEvent; shipment: Shipment }> {
  return api(`/api/logistics/shipments/${id}/events`, { method: "POST", body: JSON.stringify(event) });
}

export function trackPublic(
  trackingNumber: string
): Promise<{ shipment: Pick<Shipment, "trackingNumber" | "carrierCode" | "status" | "serviceType" | "estimatedDeliveryDate" | "createdAt" | "updatedAt"> & { sender: { city: string; country: string }; receiver: { city: string; country: string } }; events: TrackingEvent[] }> {
  return api(`/api/logistics/track?trackingNumber=${encodeURIComponent(trackingNumber)}`);
}

export function getShipmentMessages(id: string): Promise<{ messages: ShipmentMessage[] }> {
  return api(`/api/logistics/shipments/${id}/messages`);
}

export function sendShipmentMessage(id: string, text: string): Promise<{ message: ShipmentMessage }> {
  return api(`/api/logistics/shipments/${id}/messages`, { method: "POST", body: JSON.stringify({ text }) });
}

export function sendShipmentStatusEmail(
  id: string,
  input: { recipientEmail: string; recipientName: string; message: string; eventId?: string; requestId: string; recipientConfirmed: true },
): Promise<ShipmentEmailResult> {
  return api(`/api/logistics/shipments/${encodeURIComponent(id)}/email`, { method: "POST", body: JSON.stringify(input) }, 20000);
}

export function reconcileShipmentStatusEmail(id: string, requestId: string): Promise<ShipmentEmailResult> {
  return api(`/api/logistics/shipments/${encodeURIComponent(id)}/email`, { method: "POST", body: JSON.stringify({ requestId, reconcile: true }) }, 20000);
}

export async function getShipmentEmailNotifications(id: string): Promise<{ notifications: ShipmentEmailNotification[]; emailConfigured: boolean }> {
  const result = await api<{ notifications: ShipmentEmailNotification[]; emailConfigured: boolean }>(`/api/logistics/shipments/${encodeURIComponent(id)}/email`, undefined, 8000);
  if (!Array.isArray(result.notifications) || typeof result.emailConfigured !== "boolean") throw new LogisticsEmailRequestError("Email status could not be loaded. Please try again.");
  return result;
}

export function getAdminShipments(): Promise<{ shipments: Shipment[] }> {
  return api("/api/logistics/admin/shipments");
}

export function getAdminShipmentDetail(
  id: string
): Promise<{ shipment: Shipment; events: TrackingEvent[]; messages: ShipmentMessage[] }> {
  return api(`/api/logistics/admin/shipments/${id}`);
}

export type AdminShipmentUpdate = Partial<
  Pick<
    Shipment,
    | "carrierCode"
    | "serviceType"
    | "referenceNumber"
    | "sender"
    | "receiver"
    | "package"
    | "specialInstructions"
    | "estimatedDeliveryDate"
    | "shippingCost"
    | "insured"
    | "insuranceValue"
  >
>;

export function updateAdminShipment(id: string, updates: AdminShipmentUpdate): Promise<{ shipment: Shipment }> {
  return api(`/api/logistics/admin/shipments/${id}`, { method: "PATCH", body: JSON.stringify(updates) });
}
