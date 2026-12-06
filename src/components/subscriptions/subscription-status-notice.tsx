"use client";

import Link from "next/link";
import { CheckCircle2, ArrowRight } from "lucide-react";
import { useSubscriptionStatus } from "@/context/subscription-context";
import { Button } from "@/components/ui/button";

export function SubscriptionStatusNotice({ className = "" }: { className?: string }) {
  const { status, checking } = useSubscriptionStatus();
  if (checking || !status || !status.isSubscribed && !status.isAdmin) return null;
  return <section role="status" className={`flex flex-col gap-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-5 text-left sm:flex-row sm:items-center sm:justify-between ${className}`}>
    <div className="flex items-start gap-3"><CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" /><div><h2 className="font-semibold">{status.isSubscribed ? "Already subscribed" : "Administrator access enabled"}</h2><p className="mt-1 text-sm text-muted-foreground">{status.isSubscribed ? `${status.planName ?? "Your subscription"} is active. Open your included services below or return to your dashboard.` : "Open your available services below or return to your dashboard."}</p></div></div>
    <Button asChild className="shrink-0"><Link href="/dashboard">Go to dashboard <ArrowRight className="size-4" /></Link></Button>
  </section>;
}
