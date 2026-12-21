"use client";

import * as React from "react";
import { Loader2, MessageCircle, RefreshCw, Send, X } from "lucide-react";
import type { DemoChatAction, DemoChatMessage, DemoChatSender, DemoChatSnapshot } from "@/lib/banking/demo-support-types";

export type DemoChatTransport = <T>(query?: string, action?: DemoChatAction) => Promise<T>;
const mergeMessages = (old: DemoChatMessage[], next: DemoChatMessage[]) => [...new Map([...old, ...next].map(message => [message.id, message])).values()].sort((a, b) => a.sequence - b.sequence);
const validMessage = (message: DemoChatMessage | undefined) => Boolean(message && typeof message.id === "string" && typeof message.text === "string" && Number.isSafeInteger(message.sequence) && message.sequence > 0 && (message.sender === "customer" || message.sender === "support") && Number.isFinite(Date.parse(message.createdAt)));
function checkedSnapshot(result: DemoChatSnapshot) {
  if (!Array.isArray(result.messages) || !result.messages.every(validMessage)) throw new Error("Demo chat returned an incomplete response. Please refresh.");
  return result;
}

/** The demo identity is fixed, including when this panel is used inside NovaBank. */
export function DemoChatPanel({ request, sender, onClose }: { request: DemoChatTransport; sender: DemoChatSender; onClose?: () => void }) {
  const [messages, setMessages] = React.useState<DemoChatMessage[]>([]);
  const [draft, setDraft] = React.useState("");
  const [loading, setLoading] = React.useState(true), [sending, setSending] = React.useState(false), [olderLoading, setOlderLoading] = React.useState(false);
  const [hasOlder, setHasOlder] = React.useState(false), [loadError, setLoadError] = React.useState(""), [sendError, setSendError] = React.useState("");
  const live = React.useRef(false), polling = React.useRef(false), latest = React.useRef(0), readThrough = React.useRef(0);
  const pending = React.useRef<{ id: string; text: string } | null>(null), draftValue = React.useRef("");
  const scroller = React.useRef<HTMLDivElement>(null), pinned = React.useRef(true);
  const lastPresence = React.useRef(0);
  const lastId = messages.at(-1)?.id;

  const refresh = React.useCallback(async () => {
    if (polling.current || document.visibilityState === "hidden") return;
    polling.current = true;
    try {
      const result = checkedSnapshot(await request<DemoChatSnapshot>(latest.current ? `?after=${latest.current}` : ""));
      if (!live.current) return;
      if (sender === "support" && document.visibilityState === "visible" && Date.now() - lastPresence.current >= 20000) {
        lastPresence.current = Date.now();
        void request("", { action: "presence" }).catch(() => { lastPresence.current = 0; });
      }
      setMessages(current => mergeMessages(current, result.messages));
      if (!latest.current) setHasOlder(result.hasOlder);
      latest.current = Math.max(latest.current, ...result.messages.map(message => message.sequence));
      const accepted = pending.current;
      if (accepted && result.messages.some(message => message.id === accepted.id)) {
        if (draftValue.current === accepted.text) { draftValue.current = ""; setDraft(""); }
        pending.current = null; setSendError("");
      }
      setLoadError(""); setLoading(false);
      if (latest.current > readThrough.current && document.visibilityState === "visible") {
        const through = latest.current;
        await request("", { action: "read", through });
        if (live.current) readThrough.current = Math.max(readThrough.current, through);
      }
    } catch (error) { if (live.current) { setLoading(false); setLoadError(error instanceof Error ? error.message : "Could not load demo chat."); } }
    finally { polling.current = false; }
  }, [request, sender]);

  React.useEffect(() => {
    live.current = true; void refresh();
    const interval = window.setInterval(() => void refresh(), 4000);
    const resume = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", resume);
    return () => { live.current = false; window.clearInterval(interval); document.removeEventListener("visibilitychange", resume); };
  }, [refresh]);
  React.useEffect(() => { if (pinned.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight; }, [lastId]);

  async function loadOlder() {
    if (!messages.length || olderLoading) return;
    const height = scroller.current?.scrollHeight ?? 0, top = scroller.current?.scrollTop ?? 0;
    setOlderLoading(true);
    try {
      const result = checkedSnapshot(await request<DemoChatSnapshot>(`?before=${messages[0].sequence}`));
      if (!live.current) return;
      setMessages(current => mergeMessages(current, result.messages)); setHasOlder(result.hasOlder); setLoadError("");
      requestAnimationFrame(() => { if (scroller.current) scroller.current.scrollTop = top + scroller.current.scrollHeight - height; });
    } catch (error) { if (live.current) setLoadError(error instanceof Error ? error.message : "Could not load earlier messages."); }
    finally { if (live.current) setOlderLoading(false); }
  }
  async function send(event: React.FormEvent) {
    event.preventDefault(); const text = draft.trim();
    if (!text || sending) return;
    const item = pending.current?.text === text ? pending.current : { id: crypto.randomUUID(), text };
    pending.current = item; setSending(true); setSendError("");
    try {
      const result = await request<{ message: DemoChatMessage }>("", { action: "send", ...item });
      if (!validMessage(result.message) || result.message.id !== item.id) throw new Error("The message was not confirmed. Please try again.");
      if (!live.current) return;
      pinned.current = true; setMessages(current => mergeMessages(current, [result.message]));
      // Do not advance the polling cursor here: another participant may have sent an unseen message.
      pending.current = null;
      if (draftValue.current.trim() === text) { draftValue.current = ""; setDraft(""); }
      void refresh();
    } catch (error) { if (live.current) setSendError(`${error instanceof Error ? error.message : "Message was not confirmed."} Retry keeps the same request to prevent duplicates.`); }
    finally { if (live.current) setSending(false); }
  }
  return <section aria-label="Banking demo conversation" className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
    <header className="flex shrink-0 items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-4 dark:border-slate-800 dark:bg-slate-900">
      <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-cyan-600/10 text-cyan-700 dark:text-cyan-300"><MessageCircle size={20}/></span>
      <div className="min-w-0 flex-1"><h2 className="text-sm font-semibold">Banking demo support</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{sender === "support" ? "Reply to this banking profile" : "Replies from this demo profile’s EazyTool owner"}</p></div>
      <button type="button" aria-label="Refresh demo chat" onClick={() => void refresh()} className="grid size-9 shrink-0 place-items-center rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800"><RefreshCw size={16}/></button>
      {onClose && <button type="button" aria-label="Close demo chat" onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800"><X size={17}/></button>}
    </header>
    <div ref={scroller} onScroll={() => { const node = scroller.current; if (node) pinned.current = node.scrollHeight - node.scrollTop - node.clientHeight < 100; }} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
      {hasOlder && <button type="button" disabled={olderLoading} onClick={() => void loadOlder()} className="mx-auto mb-5 flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium disabled:opacity-50">{olderLoading && <Loader2 size={13} className="animate-spin"/>}Load earlier messages</button>}
      {loading ? <div role="status" className="grid min-h-40 place-items-center text-sm text-slate-500"><Loader2 className="size-5 animate-spin"/><span>Opening private demo chat…</span></div> : !messages.length && !loadError ? <div className="mx-auto grid min-h-48 max-w-xs content-center justify-items-center gap-3 text-center"><MessageCircle className="size-9 text-cyan-600"/><p className="font-semibold">Start a conversation</p><p className="text-sm leading-6 text-slate-500 dark:text-slate-400">{sender === "support" ? "Messages from this banking profile will appear here." : "Ask a question about using this banking demo."}</p></div> : null}
      <div role="log" aria-label="Demo messages" aria-live="polite" aria-relevant="additions" className="space-y-4">{messages.map(message => <div key={message.id} className={`flex ${message.sender === sender ? "justify-end" : "justify-start"}`}><div className={`max-w-[88%] rounded-2xl px-4 py-3 ${message.sender === sender ? "rounded-br-sm bg-cyan-700 text-white" : "rounded-bl-sm bg-slate-100 dark:bg-slate-800"}`}><p className="mb-1 text-[11px] font-semibold opacity-75">{message.sender === sender ? "You" : message.sender === "support" ? "Demo support" : "Demo participant"}</p><p className="whitespace-pre-wrap break-words text-sm leading-6 [overflow-wrap:anywhere]">{message.text}</p><time dateTime={message.createdAt} className="mt-2 block text-[10px] opacity-65">{new Date(message.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time></div></div>)}</div>
      {loadError && <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">{loadError}</p>}
    </div>
    <form onSubmit={send} className="shrink-0 space-y-3 border-t border-slate-200 p-4 dark:border-slate-800">
      {sendError && <p role="alert" className="text-xs leading-5 text-red-700 dark:text-red-300">{sendError}</p>}
      <label className="block"><span className="sr-only">Demo chat message</span><textarea value={draft} onChange={event => { draftValue.current = event.target.value; setDraft(event.target.value); }} maxLength={2000} rows={2} placeholder={sender === "support" ? "Reply as demo support…" : "Ask about this demo…"} className="max-h-32 min-h-20 w-full resize-y rounded-xl border border-slate-300 bg-transparent px-3 py-3 text-sm outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-600/20 dark:border-slate-700"/></label>
      <div className="flex items-center justify-between gap-3"><p className="text-[11px] text-slate-500 dark:text-slate-400">{draft.length}/2,000 · Updates automatically</p><button type="submit" disabled={sending || !draft.trim()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-cyan-700 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-800 disabled:opacity-50">{sending ? <Loader2 size={15} className="animate-spin"/> : <Send size={15}/>} {sending ? "Sending…" : sendError ? "Retry message" : "Send"}</button></div>
      <p className="text-[11px] leading-5 text-slate-500 dark:text-slate-400">Demo assistance only. Never share passwords, PINs or payment details.</p>
    </form>
  </section>;
}
