"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, Mail } from "lucide-react";
import { AuthCard } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PASSWORD_RESET_MESSAGE } from "@/lib/auth/password-reset-links";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const pending = useRef(false);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending.current || cooldown) return;
    pending.current = true; setBusy(true); setError("");
    try {
      const response = await fetch("/api/auth/password-reset", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(25000), body: JSON.stringify({ email: email.trim().toLowerCase() }) });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data) { setError(data?.error || "We couldn’t submit your request. Please try again."); return; }
      setSent(true); setCooldown(60);
    } catch { setError("We couldn’t confirm your request. Check your connection, wait a minute, and check your inbox before trying again."); }
    finally { pending.current = false; setBusy(false); }
  }

  return <AuthCard mode="recovery" title={sent ? "Check your inbox" : "Forgot your password?"} description={sent ? "Your next step will arrive by email." : "Enter the email you used to create your EazyTool account."} footer={<Link href="/auth/login" className="inline-flex items-center gap-2 font-semibold text-primary hover:underline"><ArrowLeft className="size-4" />Back to log in</Link>}>
    {sent && <div role="status" className="mb-6 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4"><CheckCircle2 className="mb-2 size-6 text-emerald-500" /><p className="text-sm leading-6">{PASSWORD_RESET_MESSAGE}</p><p className="mt-2 text-xs leading-5 text-muted-foreground">Look for a message from EazyTool. Use the newest reset link you receive.</p></div>}
    <form onSubmit={submit} className="space-y-5">
      <div className="space-y-2.5"><Label htmlFor="recovery-email">Email address</Label><Input id="recovery-email" type="email" required maxLength={254} autoComplete="email" autoCapitalize="none" spellCheck={false} inputMode="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" className="h-12" /></div>
      {error && <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive">{error}</p>}
      <Button type="submit" size="lg" className="w-full" disabled={busy || cooldown > 0}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}{busy ? "Submitting…" : cooldown ? `Resend in ${cooldown}s` : sent ? "Send another link" : "Send reset link"}{!busy && !cooldown && <ArrowRight className="size-4" />}</Button>
    </form>
  </AuthCard>;
}
