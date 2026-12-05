"use client";

import { useEffect, useState } from "react";
import { useRequireAdmin } from "@/hooks/use-require-admin";
import { getAuthHeaders } from "@/lib/licensing/client-auth";
import { ChatThread } from "@/components/support/chat-thread";
import type { ChatConversation } from "@/lib/support-chat/types";

export default function LiveChatInbox() {
  const { isAdmin, loading } = useRequireAdmin();
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    let busy = false;
    async function load() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const response = await fetch("/api/support-chat?inbox=1", { headers: await getAuthHeaders(), cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load the inbox.");
        if (active) { setConversations(data.conversations); setError(""); }
      } catch (failure) { if (active) setError(failure instanceof Error ? failure.message : "Could not load the inbox."); }
      finally { busy = false; if (active) setReady(true); }
    }
    void load();
    const timer = setInterval(load, 10000);
    document.addEventListener("visibilitychange", load);
    return () => { active = false; clearInterval(timer); document.removeEventListener("visibilitychange", load); };
  }, [isAdmin]);
  if (loading || !isAdmin) return <p className="p-10">Checking admin access…</p>;
  const current = conversations.find(item => item.id === selected);
  return <div className="mx-auto max-w-6xl px-4 py-12">
    <h1 className="text-3xl font-semibold">Live chat inbox</h1>
    <p className="mt-2 text-sm text-muted-foreground">Reply to customers here. Conversations refresh automatically. The latest 100 conversations are shown.</p>
    {error && <p role="alert" className="mt-4 text-red-500">{error}</p>}
    <div className="mt-6 grid gap-5 md:grid-cols-[300px_1fr]">
      <div className="max-h-[65dvh] space-y-2 overflow-y-auto rounded-2xl border p-3" aria-label="Conversations">
        {!ready && <p className="p-4 text-sm">Loading conversations…</p>}
        {ready && !conversations.length && !error && <p className="p-4 text-sm text-muted-foreground">No conversations yet. Customer messages will appear here.</p>}
        {conversations.map(item => <button key={item.id} onClick={() => setSelected(item.id)} aria-pressed={selected === item.id} className={`w-full rounded-xl p-3 text-left hover:bg-muted ${selected === item.id ? "bg-muted ring-1 ring-sky-500" : ""}`}><span className="block break-all text-sm font-semibold">{item.email || "Customer"}</span><span className="mt-1 block truncate text-xs text-muted-foreground">{item.lastMessage}</span>{item.awaitingReply && <span className="mt-2 inline-block rounded-full bg-sky-500/15 px-2 py-1 text-xs text-sky-600 dark:text-sky-400">Needs reply</span>}</button>)}
      </div>
      <section className="flex h-[65dvh] min-h-96 flex-col rounded-2xl border p-4">
        {current ? <><h2 className="mb-3 break-all font-semibold">{current.email || "Customer"}</h2><ChatThread key={current.id} conversationId={current.id} support /></> : <p className="m-auto text-center text-sm text-muted-foreground">Select a conversation to read and reply.</p>}
      </section>
    </div>
  </div>;
}
