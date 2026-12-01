"use client";

import * as React from "react";
import { Loader2, Search, ShieldAlert } from "lucide-react";

import { useRequireAdmin } from "@/hooks/use-require-admin";
import { getAuthHeaders } from "@/lib/licensing/client-auth";
import { formatPrice } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { Subscription, SubscriptionPlan } from "@/types/subscriptions";
import { AdminPaymentRecovery } from "@/components/subscriptions/admin-payment-recovery";

export default function AdminSubscriptionsPage() {
  const { isAdmin, loading: authLoading } = useRequireAdmin();
  const [plans, setPlans] = React.useState<SubscriptionPlan[]>([]);
  const [subscriptions, setSubscriptions] = React.useState<Subscription[]>([]);
  const [query, setQuery] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [grantEmail, setGrantEmail] = React.useState("");
  const [granting, setGranting] = React.useState(false);
  const [grantMessage, setGrantMessage] = React.useState("");
  async function grantMonth() {
    if (granting) return;
    setGranting(true);
    try {
      const response = await fetch("/api/subscriptions/admin", { method: "POST", headers: { ...await getAuthHeaders(), "Content-Type": "application/json" }, body: JSON.stringify({ email: grantEmail }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not grant access.");
      setGrantMessage(`Free access active until ${new Date(result.subscription.expiresAt).toLocaleDateString()}.`);
      await load();
    } catch (error) { setGrantMessage(error instanceof Error ? error.message : "Could not grant access."); }
    finally { setGranting(false); }
  }

  const load = React.useCallback(async () => {
    const headers = await getAuthHeaders();
    const response = await fetch("/api/subscriptions/admin", { headers });
    const data = await response.json();
    setPlans(data.plans ?? []);
    setSubscriptions(data.subscriptions ?? []);
    setLoading(false);
  }, []);

  React.useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  if (authLoading || !isAdmin) return <div className="flex justify-center py-24"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  const filtered = subscriptions.filter((item) => `${item.email} ${item.planName}`.toLowerCase().includes(query.toLowerCase()));
  return <main className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8"><h1 className="text-3xl font-semibold tracking-tight">Subscription management</h1><p className="mt-2 text-muted-foreground">Monitor the EazyTool All Access plan and active subscribers.</p>
    {!loading && !plans.length && <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-400/20 bg-amber-400/10 p-4 text-sm"><ShieldAlert className="size-4 shrink-0 text-amber-500" />No plans are configured yet.</div>}
    <section className="mt-8 grid max-w-3xl gap-4">{plans.map((plan) => <div key={plan.id} className="glass rounded-2xl p-5"><div className="flex items-center justify-between"><h2 className="font-semibold">{plan.name}</h2><Badge>Full access</Badge></div><p className="mt-1 text-sm text-muted-foreground">{plan.description}</p><div className="mt-5 grid gap-3 sm:grid-cols-3"><div className="rounded-xl border p-4"><p className="text-xs text-muted-foreground">Monthly · 1 month</p><p className="mt-1 text-xl font-semibold">{formatPrice(plan.monthlyPriceCents)}</p></div><div className="rounded-xl border p-4"><p className="text-xs text-muted-foreground">6 months</p><p className="mt-1 text-xl font-semibold">{formatPrice(plan.sixMonthPriceCents)}</p></div><div className="rounded-xl border p-4"><p className="text-xs text-muted-foreground">Yearly · 12 months</p><p className="mt-1 text-xl font-semibold">{formatPrice(plan.yearlyPriceCents)}</p></div></div><p className="mt-3 text-xs text-muted-foreground">One-time payments; access does not renew automatically.</p></div>)}</section>
    <AdminPaymentRecovery onActivated={load} />
    <section className="mt-8 max-w-3xl rounded-2xl border p-5"><h2 className="font-semibold">Grant one month free</h2><p className="mt-2 text-sm text-muted-foreground">All Access for an existing account. Expires automatically after one month, with no payment or automatic renewal.</p><label className="mt-4 block text-sm" htmlFor="grant-email">Account email</label><Input id="grant-email" type="email" value={grantEmail} onChange={(event) => setGrantEmail(event.target.value)} /><Button className="mt-3" disabled={granting || !grantEmail.trim()} onClick={grantMonth}>{granting ? "Granting…" : "Grant one month free"}</Button><p role="status" className="mt-3 text-sm">{grantMessage}</p></section>
    <section className="mt-12"><div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="text-xl font-semibold">Subscribers</h2><p className="mt-1 text-sm text-muted-foreground">{subscriptions.length} subscription records</p></div><div className="relative w-full max-w-sm"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="Search email or plan" value={query} onChange={(e) => setQuery(e.target.value)} /></div></div><div className="mt-5 overflow-x-auto rounded-2xl border border-border"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-card text-muted-foreground"><tr><th className="px-4 py-3 font-medium">Email</th><th className="px-4 py-3 font-medium">Plan</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Started</th><th className="px-4 py-3 font-medium">Access expires</th><th className="px-4 py-3 font-medium">Usage</th></tr></thead><tbody>{filtered.map((item) => <tr key={item.id} className="border-t border-border"><td className="px-4 py-3">{item.email}</td><td className="px-4 py-3">{item.planName}</td><td className="px-4 py-3"><Badge variant={item.status === "active" ? "default" : "outline"} className="capitalize">{item.status}</Badge></td><td className="px-4 py-3">{new Date(item.startedAt).toLocaleDateString()}</td><td className="px-4 py-3">{item.expiresAt ? new Date(item.expiresAt).toLocaleDateString() : "—"}</td><td className="px-4 py-3">{item.usageThisMonth} / {item.usageLimit}</td></tr>)}</tbody></table></div></section>
  </main>;
}
