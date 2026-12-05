"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Copy, Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { getBankingLoginDetails, revealBankingPassword, type BankingLoginDetails } from "@/lib/banking/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export function BankingLoginDetailsPanel({ profileId }: { profileId: string }) {
  const [details, setDetails] = useState<BankingLoginDetails | null>(null);
  const [error, setError] = useState("");
  const [password, setPassword] = useState<string | null>(null);
  const [dialog, setDialog] = useState(false);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [pinError, setPinError] = useState("");
  const epoch = useRef({ value: 0 });

  useEffect(() => {
    let active = true;
    const pending = epoch.current;
    void getBankingLoginDetails(profileId).then(result => { if (active) setDetails(result); }).catch(() => { if (active) setError("Login details could not be loaded. Refresh the page to try again."); });
    function hide() { pending.value++; setPassword(null); setPin(""); setDialog(false); }
    function onVisibility() { if (document.hidden) hide(); }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", hide);
    return () => { active = false; pending.value++; document.removeEventListener("visibilitychange", onVisibility); window.removeEventListener("blur", hide); };
  }, [profileId]);

  useEffect(() => {
    if (password === null) return;
    const timer = setTimeout(() => { epoch.current.value++; setPassword(null); }, 30000);
    return () => clearTimeout(timer);
  }, [password]);

  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); toast.success(`${label} copied.`); }
    catch { toast.error("Copy was blocked by your browser. You can select and copy the visible value."); }
  }

  async function reveal(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const requestEpoch = epoch.current.value;
    setBusy(true); setPinError("");
    try {
      const result = await revealBankingPassword(profileId, pin);
      if (requestEpoch !== epoch.current.value || document.hidden) return;
      setPassword(result.password); setPin(""); setDialog(false);
    } catch (failure) {
      if (requestEpoch === epoch.current.value) setPinError(failure instanceof Error ? failure.message : "Could not reveal the password.");
    } finally { setBusy(false); }
  }

  return <Card>
    <CardHeader><CardTitle className="flex items-center gap-2"><KeyRound className="size-5 text-primary" />Banking login details</CardTitle><p className="text-sm text-muted-foreground">The login for your currently selected banking profile.</p></CardHeader>
    <CardContent className="space-y-4">
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : !details ? <p className="text-sm text-muted-foreground">Loading login details…</p> : <>
        <div className="space-y-2"><Label htmlFor="banking-login-email">Banking email</Label><div className="flex gap-2"><Input id="banking-login-email" value={details.email} readOnly autoComplete="off" className="min-w-0" /><Button type="button" variant="outline" aria-label="Copy banking email" onClick={() => copy(details.email, "Email")}><Copy className="size-4" /><span className="hidden sm:inline">Copy email</span></Button></div></div>
        <div className="space-y-2"><Label htmlFor="banking-login-password">Banking password</Label><div className="flex flex-wrap gap-2"><Input id="banking-login-password" type={password === null ? "password" : "text"} value={password ?? "••••••••••••"} readOnly autoComplete="off" spellCheck={false} className="min-w-0 flex-1 basis-40 font-mono" aria-label={password === null ? "Banking password hidden" : "Banking password revealed"} /><Button type="button" variant="outline" disabled={!details.passwordSaved || !details.configured || !details.hasPin} aria-label={password === null ? "Reveal banking password" : "Hide banking password"} onClick={() => { if (password !== null) { epoch.current.value++; setPassword(null); } else { setPinError(""); setDialog(true); } }}>{password === null ? <Eye className="size-4" /> : <EyeOff className="size-4" />}{password === null ? "Reveal" : "Hide"}</Button><Button type="button" variant="outline" disabled={password === null} aria-label="Copy banking password" onClick={() => { if (password !== null) void copy(password, "Password"); }}><Copy className="size-4" /><span className="hidden sm:inline">Copy password</span></Button></div></div>
        {!details.configured ? <p className="text-sm text-muted-foreground">Secure password storage needs to be configured by the EazyTool administrator. Your existing banking login still works.</p> : !details.passwordSaved ? <p className="text-sm text-muted-foreground">Your earlier password wasn’t saved in a readable form. Use “Switch profile / Log out of Banking” above, then sign in again with your banking email and password to save it securely. Your password will stay the same.</p> : <p className="text-xs text-muted-foreground">Verify your transaction PIN to reveal and copy your password. It hides after 30 seconds or when you leave this tab.</p>}
        {!details.hasPin && <p className="text-sm"><Link href="/platform/banking-platform/settings" className="text-primary underline underline-offset-4">Set up a transaction PIN</Link> to enable password reveal.</p>}
      </>}
    </CardContent>
    <Dialog open={dialog} onOpenChange={value => { setDialog(value); if (!value) { epoch.current.value++; setPin(""); setPinError(""); } }}>
      <DialogContent style={{ background: "var(--background)" }}>
        <DialogTitle>Reveal your banking password</DialogTitle>
        <DialogDescription>Enter your four-digit transaction PIN for this banking profile.</DialogDescription>
        <form onSubmit={reveal} className="space-y-4">
          <Label htmlFor="banking-login-reveal-pin">Transaction PIN</Label>
          <Input id="banking-login-reveal-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, ""))} autoFocus />
          {pinError && <p role="alert" className="text-sm text-destructive">{pinError}</p>}
          <Button type="submit" disabled={busy || pin.length !== 4}>{busy && <Loader2 className="size-4 animate-spin" />}Reveal password</Button>
        </form>
      </DialogContent>
    </Dialog>
  </Card>;
}
