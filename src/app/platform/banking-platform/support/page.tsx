"use client";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useBankingAccount } from "@/lib/banking/use-account";
import { demoSupportRequest } from "@/lib/banking/client";
import { DemoChatPanel } from "@/components/banking/demo-chat-panel";

export default function BankingDemoSupportPage() {
  const { data, loading, error } = useBankingAccount();
  return <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
    <Link href="/platform/banking-platform" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft size={15}/>Banking dashboard</Link>
    <div className="mb-7 mt-6"><p className="text-xs font-semibold uppercase tracking-widest text-cyan-600">Private conversation</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Demo support inbox</h1><p className="mt-3 text-sm leading-6 text-muted-foreground">Reply to messages sent from your NovaBank demo profile. Each banking profile has its own conversation.</p>{data && <p className="mt-3 text-sm font-medium">{data.profile.email}</p>}</div>
    {loading ? <p role="status" className="flex items-center gap-2 py-16 text-muted-foreground"><Loader2 className="size-5 animate-spin"/>Opening inbox…</p> : error ? <p role="alert" className="rounded-2xl border p-6">{error}</p> : data ? <div className="h-[min(720px,calc(100dvh-12rem))] min-h-[480px] shadow-xl [&_form]:pb-24 lg:[&_form]:pb-4"><DemoChatPanel key={data.account.userId} request={demoSupportRequest} sender="support"/></div> : null}
  </main>;
}
