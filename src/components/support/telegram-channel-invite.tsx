"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowUpRight, BellRing, BookOpen, Send } from "lucide-react";
import { useSupportChatOpen } from "./support-chat-state";
import { InviteDialog } from "./invite-dialog";
import { useGuideDialogOpen } from "@/components/guides/guide-dialog-state";

const CHANNEL_URL = "https://t.me/eazy_tool";
const DISMISSED_UNTIL_KEY = "eazytool_telegram_channel_dismissed_until";
export const TELEGRAM_INVITE_ACTIVE_KEY = "eazytool_telegram_channel_invite_active";
const DISMISS_FOR_MS = 14 * 24 * 60 * 60 * 1000;

function isPublicPage(pathname: string) {
  return pathname === "/" || /^\/(services|pricing|about|contact|domains|support-templates)(\/|$)/.test(pathname);
}

export function TelegramChannelInvite() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const supportOpen = useSupportChatOpen();
  const publicPage = isPublicPage(pathname);
  const guideOpen = useGuideDialogOpen();

  useEffect(() => {
    if (guideOpen) { setVisible(false); try { window.localStorage.removeItem(TELEGRAM_INVITE_ACTIVE_KEY); } catch { /* Optional invite state. */ } return; }
    if (!publicPage || supportOpen) return;
    try {
      const dismissedUntil = Number(window.localStorage.getItem(DISMISSED_UNTIL_KEY));
      if (dismissedUntil > Date.now()) return;
    } catch {
      // Storage can be unavailable in private browsing; the invite still works.
    }
    const timer = window.setTimeout(() => {
      setVisible(true);
      try { window.localStorage.setItem(TELEGRAM_INVITE_ACTIVE_KEY, "1"); } catch { /* no-op */ }
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [publicPage, pathname, supportOpen, guideOpen]);

  function dismiss() {
    setVisible(false);
    try {
      window.localStorage.setItem(DISMISSED_UNTIL_KEY, String(Date.now() + DISMISS_FOR_MS));
      window.localStorage.removeItem(TELEGRAM_INVITE_ACTIVE_KEY);
    } catch {
      // Closing the invite must still work if storage is blocked.
    }
  }

  if (!publicPage || !visible || supportOpen || guideOpen) return null;

  return <InviteDialog accent="telegram" icon={<Send className="size-8 -translate-x-0.5" aria-hidden="true" />} eyebrow="Free community" title="Let’s keep in touch." description="New tools, quick tips and EazyTool updates, straight to your Telegram." onDismiss={dismiss}>
    <div className="mt-5 space-y-3 rounded-2xl border border-sky-500/10 bg-sky-500/[0.05] p-3.5 text-xs sm:text-[13px]">
      <p className="flex items-center gap-2.5"><BellRing className="size-4 shrink-0 text-sky-500" aria-hidden="true" />New features and product updates</p>
      <p className="flex items-center gap-2.5"><BookOpen className="size-4 shrink-0 text-sky-500" aria-hidden="true" />Simple guides and useful tips</p>
    </div>
    <a href={CHANNEL_URL} target="_blank" rel="noopener noreferrer" onClick={dismiss} className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#229ED9] to-[#168ac2] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-sky-500/20 transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500">Join Telegram channel <ArrowUpRight className="size-4" aria-hidden="true" /></a>
    <button type="button" onClick={dismiss} className="mt-2 min-h-11 w-full rounded-full px-4 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground">Maybe later</button>
  </InviteDialog>;
}
