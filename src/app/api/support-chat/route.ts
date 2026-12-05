import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { adminDb, isAdminDbConfigured } from "@/lib/licensing/admin-db";
import { verifyCaller } from "@/lib/licensing/verify-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const collection = "supportChatConversations";
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
const conversationId = (uid: string) => createHash("sha256").update(uid).digest("hex");

export async function GET(request: Request) {
  try {
    const caller = await verifyCaller(request);
    if (!caller) return reply({ error: "Please sign in to use live chat." }, 401);
    if (!isAdminDbConfigured || !adminDb) return reply({ error: "Live chat is temporarily unavailable. You can contact us on Telegram." }, 503);
    const url = new URL(request.url);
    if (url.searchParams.get("inbox") === "1") {
      if (caller.role !== "admin") return reply({ error: "Access denied." }, 403);
      const snapshot = await adminDb.collection(collection).orderBy("updatedAt", "desc").limit(100).get();
      return reply({ conversations: snapshot.docs.map(doc => {
        const data = doc.data();
        return { id: doc.id, email: data.email, updatedAt: data.updatedAt, lastMessage: data.lastMessage, awaitingReply: data.awaitingReply };
      }) });
    }
    const ownId = conversationId(caller.uid);
    const id = url.searchParams.get("conversationId") || ownId;
    if (!/^[a-f0-9]{64}$/.test(id)) return reply({ error: "Invalid conversation." }, 400);
    if (id !== ownId && caller.role !== "admin") return reply({ error: "Access denied." }, 403);
    const snapshot = await adminDb.collection(collection).doc(id).collection("messages").orderBy("createdAt", "desc").limit(100).get();
    return reply({ messages: snapshot.docs.map(doc => {
      const data = doc.data();
      return { id: doc.id, text: data.text, sender: data.sender, createdAt: data.createdAt };
    }).reverse() });
  } catch {
    return reply({ error: "We could not load live chat. Please try again or use Telegram." }, 503);
  }
}

export async function POST(request: Request) {
  try {
    const caller = await verifyCaller(request);
    if (!caller) return reply({ error: "Please sign in to use live chat." }, 401);
    if (!isAdminDbConfigured || !adminDb) return reply({ error: "Live chat is temporarily unavailable. You can contact us on Telegram." }, 503);
    // Bound the body before parsing; never store HTML or client-asserted identity/role.
    if (Number(request.headers.get("content-length") || 0) > 12000) return reply({ error: "Message is too long." }, 413);
    const raw = await request.text();
    if (raw.length > 12000) return reply({ error: "Message is too long." }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return reply({ error: "Invalid message." }, 400); }
    if (!body || typeof body.text !== "string" || !body.text.trim() || body.text.trim().length > 2000 || typeof body.id !== "string" || !/^[a-f0-9-]{36}$/i.test(body.id)) return reply({ error: "Enter a message of 1–2,000 characters." }, 400);
    const ownId = conversationId(caller.uid);
    const id = body.conversationId || ownId;
    if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id)) return reply({ error: "Invalid conversation." }, 400);
    if (id !== ownId && caller.role !== "admin") return reply({ error: "Access denied." }, 403);
    const sender = caller.role === "admin" && body.conversationId ? "support" : "customer";
    const ref = adminDb.collection(collection).doc(id);
    const messageRef = ref.collection("messages").doc(body.id);
    const now = new Date().toISOString();
    const result = await adminDb.runTransaction(async transaction => {
      const existing = await transaction.get(messageRef);
      const conversation = await transaction.get(ref);
      if (existing.exists) {
        const data = existing.data()!;
        // A different sender cannot use the same request ID to overwrite a message.
        if (data.sender !== sender || data.text !== body.text.trim()) return 409;
        return 200;
      }
      if (sender === "support" && !conversation.exists) return 404;
      const lastSent = conversation.data()?.[sender === "support" ? "lastSupportSentAt" : "lastCustomerSentAt"];
      if (lastSent && Date.parse(now) - Date.parse(lastSent) < 1500) return 429;
      transaction.set(messageRef, { text: body.text.trim(), sender, createdAt: now });
      transaction.set(ref, {
        ...(sender === "customer" ? { userId: caller.uid, email: caller.email } : {}),
        updatedAt: now, lastMessage: body.text.trim().slice(0, 160), awaitingReply: sender === "customer",
        [sender === "support" ? "lastSupportSentAt" : "lastCustomerSentAt"]: now,
      }, { merge: true });
      return 200;
    });
    if (result === 429) return reply({ error: "Please wait a moment before sending another message." }, 429);
    if (result !== 200) return reply({ error: result === 404 ? "Conversation not found." : "Please send this as a new message." }, result);
    return reply({ sent: true });
  } catch {
    return reply({ error: "Your message was not confirmed. Please retry or contact us on Telegram." }, 503);
  }
}
