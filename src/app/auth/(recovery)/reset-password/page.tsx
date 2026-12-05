"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";
import { AuthCard } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { readResetCode } from "@/lib/auth/password-reset-links";

type State = "checking" | "ready" | "invalid" | "unavailable" | "success" | "uncertain";

export default function ResetPasswordPage() {
  const code = useRef<string | null>(null);
  const extracted = useRef(false);
  const pending = useRef(false);
  const [state, setState] = useState<State>("checking");
  const [retry, setRetry] = useState(0);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!extracted.current) {
      code.current = readResetCode(window.location.hash, window.location.search);
      extracted.current = true;
      // Keep the code only in this component's memory, not history, referrers or browser storage.
      window.history.replaceState(null, "", window.location.pathname);
    }
    const token = code.current;
    if (!token) { setState("invalid"); return; }
    setState("checking");
    void fetch("/api/auth/password-reset/complete", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(25000), body: JSON.stringify({ action: "verify", code: token }) })
      .then(async response => {
        const data = await response.json().catch(() => null);
        if (!active) return;
        if (response.ok && typeof data?.email === "string") { setEmail(data.email); setState("ready"); }
        else { setState(data?.code === "INVALID_LINK" ? "invalid" : "unavailable"); setError(data?.error || "We couldn’t check this link. Please try again."); }
      })
      .catch(() => { if (active) { setState("unavailable"); setError("We couldn’t check this link. Check your connection and try again."); } });
    return () => { active = false; };
  }, [retry]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending.current || state !== "ready" || !code.current) return;
    if (password.length < 8 || password.length > 128) { setError("Use a password of 8–128 characters."); return; }
    if (password !== confirmation) { setError("The passwords don’t match."); return; }
    pending.current = true; setBusy(true); setError("");
    try {
      const response = await fetch("/api/auth/password-reset/complete", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(25000), body: JSON.stringify({ action: "confirm", code: code.current, password }) });
      const data = await response.json().catch(() => null);
      if (response.ok && data?.reset === true) { setState("success"); code.current = null; }
      else if (data?.code === "WEAK_PASSWORD") { setError(data.error); return; }
      else if (data?.code === "INVALID_LINK") { setState("invalid"); code.current = null; }
      else { setState("uncertain"); setError(data?.error || "We couldn’t confirm the result. Try signing in with your new password before requesting another reset link."); code.current = null; }
      setPassword(""); setConfirmation(""); setShow(false);
    } catch { setState("uncertain"); setError("We couldn’t confirm the result. Try signing in with your new password before requesting another reset link."); code.current = null; setPassword(""); setConfirmation(""); }
    finally { pending.current = false; setBusy(false); }
  }

  return <AuthCard mode="recovery" title={state === "success" ? "Password updated" : "Choose a new password"} description={state === "ready" ? `Set a new password for ${email}.` : "Securely recover access to your EazyTool account."} footer={<Link href="/auth/login" className="font-semibold text-primary hover:underline">Back to log in</Link>}>
    {state === "checking" && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Checking your reset link…</p>}
    {state === "ready" && <form onSubmit={submit} className="space-y-5">
      <div className="space-y-2.5"><Label htmlFor="reset-password">New password</Label><div className="relative"><Input id="reset-password" type={show ? "text" : "password"} required minLength={8} maxLength={128} autoComplete="new-password" className="h-12 pr-12" value={password} onChange={event => setPassword(event.target.value)} placeholder="At least 8 characters" disabled={busy} /><button type="button" aria-label={show ? "Hide new password" : "Show new password"} aria-controls="reset-password" onClick={() => setShow(value => !value)} className="absolute inset-y-0 right-1 grid w-11 place-items-center rounded-xl text-muted-foreground focus-visible:outline-2 focus-visible:outline-primary">{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></div></div>
      <div className="space-y-2.5"><Label htmlFor="reset-confirmation">Confirm new password</Label><Input id="reset-confirmation" type="password" required minLength={8} maxLength={128} autoComplete="new-password" className="h-12" value={confirmation} onChange={event => setConfirmation(event.target.value)} disabled={busy} /></div>
      {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy && <Loader2 className="size-4 animate-spin" />}{busy ? "Updating password…" : "Update password"}</Button>
    </form>}
    {state === "success" && <div role="status" className="space-y-5"><CheckCircle2 className="size-9 text-emerald-500" /><p className="text-sm leading-6 text-muted-foreground">Your EazyTool password has been updated. Sign in with your new password to continue.</p><Button asChild size="lg" className="w-full"><Link href="/auth/login">Log in to EazyTool</Link></Button></div>}
    {state === "invalid" && <div className="space-y-5"><p role="alert" className="text-sm leading-6 text-muted-foreground">This reset link is missing, expired, or has already been used. Open your latest reset email again, or request a new link.</p><Button asChild className="w-full"><Link href="/auth/forgot-password">Request a new reset link</Link></Button></div>}
    {state === "unavailable" && <div className="space-y-5"><p role="alert" className="text-sm text-muted-foreground">{error}</p><Button onClick={() => setRetry(value => value + 1)}>Try again</Button></div>}
    {state === "uncertain" && <div className="space-y-5"><p role="alert" className="text-sm leading-6 text-muted-foreground">{error}</p><Button asChild className="w-full"><Link href="/auth/login">Try signing in</Link></Button><Link href="/auth/forgot-password" className="block text-center text-sm font-semibold text-primary hover:underline">Request another reset link</Link></div>}
  </AuthCard>;
}
