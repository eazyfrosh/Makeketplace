"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Send, Loader2 } from "lucide-react";
import { getAuthHeaders } from "@/lib/licensing/client-auth";
import type { ChatMessage } from "@/lib/support-chat/types";

export function ChatThread({ conversationId, support = false }: { conversationId?: string; support?: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const pending = useRef<{ id: string; text: string } | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const inputId = useId();
  const refresh = useCallback(async () => {
    const response = await fetch(`/api/support-chat${conversationId ? `?conversationId=${encodeURIComponent(conversationId)}` : ""}`, { headers: await getAuthHeaders(), cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load messages.");
    return data.messages as ChatMessage[];
  }, [conversationId]);

  useEffect(() => {
    let active = true;
    let busy = false;
    async function load() {
      if (busy || document.hidden) return;
      busy = true;
      try { const data = await refresh(); if (active) { setMessages(data); setLoadError(""); } }
      catch (failure) { if (active) setLoadError(failure instanceof Error ? failure.message : "Could not load messages."); }
      finally { busy = false; if (active) setLoading(false); }
    }
    void load();
    const timer = setInterval(load, 5000);
    document.addEventListener("visibilitychange", load);
    return () => { active = false; clearInterval(timer); document.removeEventListener("visibilitychange", load); };
  }, [refresh]);

  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages.length]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true); setError("");
    if (pending.current?.text !== text.trim()) pending.current = { id: crypto.randomUUID(), text: text.trim() };
    try {
      const response = await fetch("/api/support-chat", { method: "POST", headers: { "Content-Type": "application/json", ...await getAuthHeaders() }, body: JSON.stringify({ ...pending.current, ...(conversationId ? { conversationId } : {}) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not send your message.");
      pending.current = null; setText("");
      setMessages(await refresh());
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not confirm your message. Please retry."); }
    finally { setSending(false); }
  }

  return <div className="flex min-h-0 flex-1 flex-col gap-3">
    <div role="log" aria-label="Chat messages" aria-live="polite" aria-relevant="additions" className="min-h-40 flex-1 space-y-3 overflow-y-auto overscroll-contain rounded-xl bg-muted/40 p-3">
      {loading && <p className="text-sm text-muted-foreground">Loading your conversation…</p>}
      {!loading && !messages.length && <p className="py-8 text-center text-sm text-muted-foreground">{support ? "No messages yet." : "Hi! How can we help you today? Send a message to our support team."}</p>}
      {messages.map(message => { const mine = message.sender === (support ? "support" : "customer"); return <div key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}><div className={`max-w-[88%] rounded-2xl px-3 py-2 ${mine ? "bg-sky-600 text-white" : "border bg-background"}`}><p className="mb-1 text-[10px] font-semibold opacity-75">{message.sender === "support" ? "EazyTool support" : support ? "Customer" : "You"}</p><p className="whitespace-pre-wrap break-words text-sm [overflow-wrap:anywhere]">{message.text}</p><time dateTime={message.createdAt} className="mt-1 block text-[10px] opacity-70">{new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></div></div>; })}
      <div ref={end} />
    </div>
    {(error || loadError) && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error || loadError}</p>}
    <form onSubmit={send} className="flex items-end gap-2">
      <label className="sr-only" htmlFor={inputId}>Your message</label>
      <textarea id={inputId} value={text} onChange={event => setText(event.target.value)} maxLength={2000} rows={2} required disabled={sending} placeholder="Write your message…" className="min-w-0 flex-1 resize-none rounded-xl border bg-background p-3 text-sm focus-visible:outline-2 focus-visible:outline-sky-500" />
      <button type="submit" disabled={sending || !text.trim()} aria-label="Send message" className="grid size-11 shrink-0 place-items-center rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500">{sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}</button>
    </form>
    <p className="text-[11px] text-muted-foreground">Replies appear here automatically. Please don’t share passwords or card details.</p>
  </div>;
}
