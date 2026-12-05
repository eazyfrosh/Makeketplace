"use client";

import { useEffect, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";

/** A compact, opaque invitation card with room around it even on narrow phones. */
export function InviteDialog({ title, description, accent, icon, eyebrow, children, onDismiss }: {
  title: string;
  description: string;
  accent: "telegram" | "subscription";
  icon: ReactNode;
  eyebrow: string;
  children: ReactNode;
  onDismiss: () => void;
}) {
  const telegram = accent === "telegram";
  const [privacyOpen, setPrivacyOpen] = useState(true);
  useEffect(() => {
    // The existing cookie chooser owns this visible dialog ID. Wait for it
    // without changing cookie consent, dismissal storage, or invitation timers.
    const sync = () => setPrivacyOpen(Boolean(document.getElementById("analytics-consent-title")));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return <Dialog.Root open={!privacyOpen} onOpenChange={open => { if (!open) onDismiss(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[90] bg-slate-950/55 backdrop-blur-[5px] motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0 motion-safe:duration-200" />
      <Dialog.Content
        className="fixed left-1/2 top-1/2 z-[91] flex max-h-[calc(100dvh-3rem)] w-[calc(100%-3rem)] max-w-[360px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[2rem] border border-white/15 text-card-foreground shadow-[0_24px_90px_-24px_rgba(0,0,0,0.65)] outline-none motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0 motion-safe:data-[state=open]:zoom-in-95 motion-safe:duration-200 sm:max-w-[400px]"
        style={{ background: "var(--card)" }}
      >
        <div className="min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain">
          <div className={`relative flex h-28 shrink-0 items-center overflow-hidden px-6 sm:h-32 sm:px-7 ${telegram ? "bg-gradient-to-br from-sky-500/20 via-cyan-400/10 to-transparent" : "bg-gradient-to-br from-violet-500/20 via-fuchsia-400/10 to-transparent"}`}>
            <div aria-hidden="true" className={`pointer-events-none absolute -right-5 -top-12 size-40 rounded-full border ${telegram ? "border-sky-400/15" : "border-violet-400/15"}`} />
            <div aria-hidden="true" className={`pointer-events-none absolute right-5 -top-4 size-28 rounded-full border ${telegram ? "border-sky-400/15" : "border-violet-400/15"}`} />
            <span className={`relative grid size-16 shrink-0 place-items-center rounded-[1.3rem] text-white ring-4 ring-white/10 shadow-lg ${telegram ? "bg-gradient-to-br from-[#38bdf8] to-[#168ac2] shadow-sky-500/20" : "bg-gradient-to-br from-violet-400 to-indigo-600 shadow-violet-500/20"}`}>{icon}</span>
            <span className={`ml-4 rounded-full border px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.13em] ${telegram ? "border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300" : "border-violet-500/20 bg-violet-500/10 text-violet-700 dark:text-violet-300"}`}>{eyebrow}</span>
          </div>
          <div className="px-6 pb-5 pt-1 sm:px-7 sm:pb-6">
            <Dialog.Title className="pr-1 text-[25px] font-semibold leading-[1.2] tracking-[-0.04em] sm:text-[28px]">{title}</Dialog.Title>
            <Dialog.Description className="mt-3 text-[13px] leading-6 text-muted-foreground sm:text-sm">{description}</Dialog.Description>
            {children}
          </div>
        </div>
        <Dialog.Close autoFocus aria-label={`Close ${telegram ? "Telegram" : "subscription"} invitation`} className="absolute right-3 top-3 grid size-11 place-items-center rounded-full border border-border/50 bg-card/80 text-muted-foreground backdrop-blur transition hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"><X className="size-4" aria-hidden="true" /></Dialog.Close>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
