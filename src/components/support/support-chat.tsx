"use client";

import { useState } from "react";
import Link from "next/link";
import { MessageCircle, Send, ArrowLeft } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { usePathname } from "next/navigation";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { ChatThread } from "./chat-thread";
import { setSupportChatOpen, useSupportChatOpen } from "./support-chat-state";

export function SupportChat({ telegramUrl }: { telegramUrl: string }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const open = useSupportChatOpen();
  const setOpen = setSupportChatOpen;
  const [chatting, setChatting] = useState(false);
  return <Dialog open={open} onOpenChange={value => { setOpen(value); if (!value) setChatting(false); }}>
    <DialogTrigger asChild><button aria-label="Open support: live chat or Telegram" className="support-chat-launcher fixed bottom-20 right-4 z-[70] flex min-h-14 items-center gap-2 rounded-full bg-sky-600 px-4 text-white shadow-xl shadow-sky-950/20 transition hover:bg-sky-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 sm:bottom-6 sm:right-6"><MessageCircle className="size-6" /><span className="text-sm font-semibold">Need help?</span></button></DialogTrigger>
    <DialogContent style={{ background: "var(--background)" }} className="z-[80] flex max-h-[85dvh] w-[calc(100%-2rem)] flex-col border p-5 sm:max-w-sm">
      <DialogTitle>{chatting ? "Chat with EazyTool" : "How can we help?"}</DialogTitle>
      <DialogDescription>{chatting ? "Send a message. Our team will reply here when available." : "Choose where you’d like to talk to our support team."}</DialogDescription>
      {chatting ? <>
        <button onClick={() => setChatting(false)} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3" /> Support options</button>
        {loading ? <p>Checking your account…</p> : user ? <div className="flex min-h-0 flex-1 flex-col" style={{ height: "min(480px, 55dvh)" }}><ChatThread key={user.uid} /></div> : <div className="rounded-xl border p-5 text-center"><p className="text-sm text-muted-foreground">Sign in to keep your conversation private and return to your replies. No subscription is needed.</p><Link href={`/auth/login?next=${encodeURIComponent(pathname)}`} onClick={() => setOpen(false)} className="mt-4 inline-flex rounded-xl bg-sky-600 px-5 py-3 text-sm font-semibold text-white">Sign in to chat</Link></div>}
      </> : <button onClick={() => setChatting(true)} className="flex items-center gap-3 rounded-2xl border p-4 text-left transition hover:bg-muted focus-visible:outline-2 focus-visible:outline-sky-500"><span className="rounded-xl bg-sky-500/10 p-3 text-sky-500"><MessageCircle className="size-5" /></span><span><span className="block font-semibold">Live chat</span><span className="text-xs text-muted-foreground">Message us right here on EazyTool</span></span></button>}
      <a href={telegramUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-2xl border p-4 transition hover:bg-muted focus-visible:outline-2 focus-visible:outline-sky-500"><span className="rounded-xl bg-sky-500/10 p-3 text-sky-500"><Send className="size-5" /></span><span><span className="block font-semibold">Telegram chat</span><span className="text-xs text-muted-foreground">Continue in Telegram ↗</span></span></a>
    </DialogContent>
  </Dialog>;
}
