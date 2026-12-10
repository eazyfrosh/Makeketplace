"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Check, Crown } from "lucide-react";
import { TELEGRAM_INVITE_ACTIVE_KEY } from "@/components/support/telegram-channel-invite";
import { useSupportChatOpen } from "./support-chat-state";
import { InviteDialog } from "./invite-dialog";
import { useSubscriptionStatus } from "@/context/subscription-context";
import { useGuideDialogOpen } from "@/components/guides/guide-dialog-state";

const DISMISSED_UNTIL_KEY = "eazytool_subscription_invite_dismissed_until";
const DISMISS_FOR_MS = 14 * 24 * 60 * 60 * 1000;

function isPublicPage(pathname: string) {
  return pathname === "/" || /^\/(services|pricing|about|contact|domains|support-templates)(\/|$)/.test(pathname);
}

export function SubscriptionInvite() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const supportOpen = useSupportChatOpen();
  const publicPage = isPublicPage(pathname);
  const guideOpen = useGuideDialogOpen();
  const { status, checking } = useSubscriptionStatus();
  const alreadyHasAccess = Boolean(status?.isSubscribed || status?.isAdmin);

  useEffect(() => {
    if (guideOpen) { setVisible(false); return; }
    if (!publicPage || pathname === "/pricing" || supportOpen || checking || alreadyHasAccess) return;
    try {
      const dismissedUntil = Number(window.localStorage.getItem(DISMISSED_UNTIL_KEY));
      if (dismissedUntil > Date.now()) return;
    } catch {
      // The popup remains usable when browser storage is unavailable.
    }
    const timer = window.setTimeout(() => {
      try {
        if (window.localStorage.getItem(TELEGRAM_INVITE_ACTIVE_KEY) === "1") return;
      } catch {
        // Continue when browser storage is unavailable.
      }
      setVisible(true);
    }, 15000);
    return () => window.clearTimeout(timer);
  }, [pathname, publicPage, supportOpen, checking, alreadyHasAccess, guideOpen]);

  function dismiss() {
    setVisible(false);
    try {
      window.localStorage.setItem(DISMISSED_UNTIL_KEY, String(Date.now() + DISMISS_FOR_MS));
    } catch {
      // Closing the invitation must still work if storage is blocked.
    }
  }

  if (!publicPage || pathname === "/pricing" || !visible || supportOpen || checking || alreadyHasAccess || guideOpen) return null;

  return <InviteDialog accent="subscription" icon={<Crown className="size-8" aria-hidden="true" />} eyebrow="All Access" title="Bring your next idea to life." description="Your favourite tools and templates, together in one easy workspace." onDismiss={dismiss}>
    <ul className="mt-5 space-y-3 text-xs sm:text-[13px]">
      {["Website Builder and templates", "Email, receipts and itineraries", "Tracking pages and QR codes"].map(benefit => <li key={benefit} className="flex items-center gap-2.5"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-violet-500/10"><Check className="size-3 text-violet-600 dark:text-violet-300" aria-hidden="true" /></span>{benefit}</li>)}
    </ul>
    <div className="mt-5 flex flex-wrap items-center gap-1.5 text-[10px] font-medium text-muted-foreground">{["Monthly", "6 months", "Yearly"].map(period => <span key={period} className="rounded-full border border-border/60 bg-muted/40 px-2.5 py-1">{period}</span>)}<span className="ml-1">No auto-renewal</span></div>
    <Link href="/pricing" onClick={dismiss} className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-violet-500 to-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-500/20 transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500">View subscription plans <ArrowRight className="size-4" aria-hidden="true" /></Link>
    <button type="button" onClick={dismiss} className="mt-2 min-h-11 w-full rounded-full px-4 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground">Maybe later</button>
  </InviteDialog>;
}
