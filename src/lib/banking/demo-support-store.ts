import "server-only";
import { adminDb } from "@/lib/licensing/admin-db";
import type { DemoChatAction, DemoChatMessage, DemoChatSender, DemoChatSnapshot } from "./demo-support-types";

export class DemoChatError extends Error { constructor(message: string, public status = 400) { super(message); } }
export const validDemoProfileId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id);
const collection = "bankingDemoConversations";
const pageSize = 50;
function database() { if (!adminDb) throw new DemoChatError("Demo chat is temporarily unavailable. Please try again later.", 503); return adminDb; }
function cursor(value: string | null) {
  if (value === null) return undefined;
  if (!/^\d{1,12}$/.test(value) || !Number.isSafeInteger(Number(value))) throw new DemoChatError("Invalid message cursor.");
  return Number(value);
}
export async function readDemoChatBody(request: Request): Promise<DemoChatAction> {
  if (Number(request.headers.get("content-length")) > 12000) throw new DemoChatError("Message is too long.", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new DemoChatError("Enter a message.");
  const chunks: Uint8Array[] = []; let size = 0;
  try { while (true) { const next = await reader.read(); if (next.done) break; size += next.value.byteLength; if (size > 12000) { await reader.cancel(); throw new DemoChatError("Message is too long.", 413); } chunks.push(next.value); } }
  finally { reader.releaseLock(); }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new DemoChatError("Invalid message."); }
  if (body?.action === "presence") return { action: "presence" };
  if (body?.action === "read" && Number.isSafeInteger(body.through) && body.through >= 0) return { action: "read", through: body.through };
  if (body?.action !== "send" || typeof body.id !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.id) || typeof body.text !== "string" || !body.text.trim() || body.text.trim().length > 2000) throw new DemoChatError("Enter a message of 1–2,000 characters.");
  return { action: "send", id: body.id.toLowerCase(), text: body.text.trim() };
}
export async function getDemoChat(profileId: string, ownerUserId: string, sender: DemoChatSender, url: URL): Promise<DemoChatSnapshot> {
  const db = database(), ref = db.collection(collection).doc(profileId);
  const thread = (await ref.get()).data();
  if (thread && thread.ownerUserId !== ownerUserId) throw new DemoChatError("Conversation access denied.", 403);
  const before = cursor(url.searchParams.get("before")), after = cursor(url.searchParams.get("after"));
  if (before !== undefined && after !== undefined) throw new DemoChatError("Choose one message cursor.");
  const unread = Number(thread?.[sender === "support" ? "lastCustomerSequence" : "lastSupportSequence"] ?? 0) > Number(thread?.[`${sender}ReadThrough`] ?? 0);
  const result: DemoChatSnapshot = { profileId, messages: [], unread, hasOlder: false, hasMoreNew: false };
  if (sender === "customer") result.supportActive = Number(thread?.supportSeenAt ?? 0) > Date.now() - 45000;
  if (url.searchParams.get("summary") === "1" || !thread) return result;
  let query = ref.collection("messages").orderBy("sequence", after === undefined ? "desc" : "asc");
  if (before !== undefined) query = query.where("sequence", "<", before);
  if (after !== undefined) query = query.where("sequence", ">", after);
  const snapshot = await query.limit(pageSize + 1).get();
  result.messages = snapshot.docs.slice(0, pageSize).map(doc => { const data = doc.data(); return { id: doc.id, sequence: data.sequence, sender: data.sender, text: data.text, createdAt: data.createdAt } as DemoChatMessage; });
  if (after === undefined) { result.messages.reverse(); result.hasOlder = snapshot.docs.length > pageSize; }
  else result.hasMoreNew = snapshot.docs.length > pageSize;
  return result;
}
export async function updateDemoChat(profileId: string, ownerUserId: string, sender: DemoChatSender, action: DemoChatAction) {
  const db = database(), ref = db.collection(collection).doc(profileId);
  return db.runTransaction(async transaction => {
    const thread = (await transaction.get(ref)).data();
    if (thread && thread.ownerUserId !== ownerUserId) throw new DemoChatError("Conversation access denied.", 403);
    if (action.action === "presence") {
      if (sender !== "support") throw new DemoChatError("Only the profile owner can update presence.", 403);
      const now = Date.now();
      if (now - Number(thread?.supportSeenAt ?? 0) >= 15000) {
        transaction.set(ref, { profileId, ownerUserId, supportSeenAt: now }, { merge: true });
      }
      return { ok: true };
    }
    if (action.action === "read") {
      const previous = Number(thread?.[`${sender}ReadThrough`] ?? 0), next = Math.max(previous, Math.min(action.through, Number(thread?.sequence ?? 0)));
      if (thread && next > previous) transaction.set(ref, { [`${sender}ReadThrough`]: next }, { merge: true });
      return { ok: true };
    }
    const messageRef = ref.collection("messages").doc(action.id);
    const existing = (await transaction.get(messageRef)).data();
    if (existing) {
      if (existing.sender !== sender || existing.text !== action.text) throw new DemoChatError("That request was already used. Send a new message.", 409);
      return { ok: true, message: { id: action.id, ...existing } as DemoChatMessage };
    }
    const now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
    if (now - Number(thread?.[`${sender}LastSentAt`] ?? 0) < 1500) throw new DemoChatError("Please wait a moment before sending another message.", 429);
    const count = thread?.[`${sender}Day`] === day ? Number(thread[`${sender}DailyCount`] ?? 0) : 0;
    if (count >= 200) throw new DemoChatError("Today's demo chat limit has been reached. Please try again tomorrow.", 429);
    const sequence = Number(thread?.sequence ?? 0) + 1;
    const message: DemoChatMessage = { id: action.id, sequence, sender, text: action.text, createdAt: new Date(now).toISOString() };
    transaction.create(messageRef, message);
    transaction.set(ref, { profileId, ownerUserId, sequence, updatedAt: message.createdAt, [sender === "customer" ? "lastCustomerSequence" : "lastSupportSequence"]: sequence, [`${sender}LastSentAt`]: now, [`${sender}Day`]: day, [`${sender}DailyCount`]: count + 1 }, { merge: true });
    return { ok: true, message };
  });
}
