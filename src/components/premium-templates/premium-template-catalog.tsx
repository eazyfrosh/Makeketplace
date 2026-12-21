"use client";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ExternalLink, Eye, Loader2, Monitor, Pencil, Settings, Smartphone, Tablet } from "lucide-react";
import { auth } from "@/lib/firebase/client";
import { getAuthHeaders } from "@/lib/licensing/client-auth";
import { trackServiceUsage } from "@/lib/analytics/ga4";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const templates = [
  { id: "elite-broker", name: "ELITE BROKER", url: "https://premium-broker-platform.vercel.app", accent: "text-emerald-400", description: "A premium dark investment-dashboard design with customer-specific branding and private owner controls.", workspaceReady: true },
  { id: "volterra", name: "Tesla Investment Broker", url: "https://tesla-blush-nine.vercel.app", accent: "text-rose-400", description: "A cinematic electric-vehicle and market-simulation experience with customer-specific branding and private owner controls.", workspaceReady: true },
  { id: "novabank-dashboard", name: "NovaBank Dashboard", url: "https://novabank-dashboard.vercel.app", previewImage: "/premium-templates/novabank-dashboard-preview.png", accent: "text-cyan-300", description: "A polished digital-banking dashboard with private branding, colors, logo, chat widgets, copyright controls, and a customer-specific preview.", workspaceReady: true },
  { id: "swiftstream-cargo", name: "SwiftStream Cargo", url: "https://swiftstreamcargo.vercel.app", accent: "text-orange-300", description: "A modern logistics and freight website with customer-specific branding, private shipment administration, responsive layouts, and polished cargo-focused presentation.", workspaceReady: true },
  { id: "tradeflow", name: "TradeFlow", url: "https://trading-platform-phi-hazel.vercel.app", accent: "text-amber-300", description: "A premium glassmorphic trading-platform design with a private customer website, live branding editor, isolated owner's admin, demo-user management, and simulated balance controls.", workspaceReady: true },
] as const;
type Destination = "admin" | "editor" | "preview";
type PreviewMode = "desktop" | "tablet" | "mobile";

export function PremiumTemplateCatalog() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  const [ready, setReady] = useState<{ id: string; open: () => void } | null>(null);
  const pending = useRef<AbortController | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<PreviewMode>("desktop");
  useEffect(() => {
    function reset() {
      pending.current?.abort();
      pending.current = null;
      setBusy(null);
      setReady(null);
    }
    window.addEventListener("pagehide", reset);
    window.addEventListener("pageshow", resetOnRestore);
    function resetOnRestore(event: PageTransitionEvent) {
      if (event.persisted) reset();
    }
    return () => {
      window.removeEventListener("pagehide", reset);
      window.removeEventListener("pageshow", resetOnRestore);
      pending.current?.abort();
      pending.current = null;
    };
  }, []);

  async function openProtected(templateId: string, destination: Destination) {
    if (pending.current && !ready) return;
    pending.current?.abort();
    setReady(null);
    const controller = new AbortController();
    pending.current = controller;
    setBusy(templateId + "-" + destination);
    setError(null);
    function finish(message?: string) {
      if (pending.current !== controller) return;
      pending.current = null;
      setBusy(null);
      setReady(null);
      if (message) setError({ id: templateId, message });
      controller.abort();
    }
    let timer = window.setTimeout(() => finish("Opening this website took too long. Check your connection and try again."), 20000);
    const { signal } = controller;
    signal.addEventListener("abort", () => window.clearTimeout(timer), { once: true });
    try {
      await auth?.authStateReady();
      if (signal.aborted) return;
      const identity = auth?.currentUser;
      const headers = await getAuthHeaders();
      if (signal.aborted) return;
      const login = "/auth/login?next=" + encodeURIComponent("/services/premium-templates#templates");
      if (!Object.keys(headers).length) { window.location.assign(login); return; }
      const response = await fetch("/api/licenses/issue-access-token", {
        method: "POST", signal, headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ serviceSlug: "premium-templates", templateId, destination }),
      });
      if (signal.aborted) return;
      if (response.status === 401) { window.location.assign(login); return; }
      const data = await response.json().catch(() => null);
      if (signal.aborted) return;
      if (!response.ok || !data?.redirectUrl) {
        finish(data?.error || "Unable to open this template. Please try again.");
        return;
      }
      if (destination === "preview") {
        setPreviewMode("desktop");
        setPreviewUrl(data.redirectUrl);
        finish();
      } else if (destination === "editor") {
        // Access succeeded. Keep the signed URL out of the DOM and storage.
        // A fresh user gesture can open the editor if automatic navigation stalls.
        window.clearTimeout(timer);
        timer = window.setTimeout(() => finish("This editor link expired. Click Editor to reconnect."), 60000);
        const url = data.redirectUrl;
        const expires = Date.now() + 60000;
        const open = () => {
          if (signal.aborted) return;
          if (Date.now() >= expires || auth?.currentUser !== identity) {
            finish("Please click Editor again to refresh access.");
            return;
          }
          window.open(url, "_blank", "noopener,noreferrer");
        };
        // Commit before the browser can suspend React during a slow navigation.
        flushSync(() => {
          setBusy(null);
          setReady({ id: templateId, open });
        });
        try { window.location.assign(url); } catch { /* Manual opening remains available. */ }
      } else {
        // Keep the timeout until pagehide in case the browser cancels navigation.
        window.location.assign(data.redirectUrl);
      }
      trackServiceUsage("premium-templates");
    } catch {
      finish("Unable to open this template. Check your connection and try again.");
    }
  }
  const previewWidth = previewMode === "mobile" ? "w-[390px] max-w-full" : previewMode === "tablet" ? "w-[820px] max-w-full" : "w-full";
  return <section id="templates" className="scroll-mt-20 border-y border-white/10 bg-slate-950 px-4 py-16 text-white sm:px-6 lg:px-8"><div className="mx-auto max-w-7xl">
    <p className="text-sm font-semibold uppercase tracking-[0.22em] text-emerald-400">Website Builder</p><h2 className="mt-3 text-3xl font-semibold sm:text-4xl">Choose the website you want to build</h2><p className="mt-4 max-w-3xl text-slate-300">Every ready-to-use design includes your own private editor and owner dashboard. Preview a website first, then personalize its name, logo, colors and content.</p>
    <div className="mt-10 grid gap-7 lg:grid-cols-2">{templates.map((template) => <article key={template.id} className="overflow-hidden rounded-3xl border border-white/10 bg-white/[.04] shadow-2xl">
      <a href={template.url} target="_blank" rel="noopener noreferrer" className="block h-72 overflow-hidden border-b border-white/10 bg-white" aria-label={`View ${template.name} ${"repositoryOnly" in template ? "repository" : "demo"}`}>{"previewImage" in template ? <img src={template.previewImage} alt={`${template.name} website preview`} className="size-full object-cover object-top" /> : "repositoryOnly" in template ? <div className="relative h-full overflow-hidden bg-[#070b12] p-7 text-white"><div className="absolute -right-16 -top-20 size-64 rounded-full bg-amber-400/15 blur-3xl" /><div className="relative flex items-center justify-between border-b border-white/10 pb-5"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-amber-400 font-black text-slate-950">T</span><span className="text-lg font-semibold">TradeFlow</span></div><span className="rounded-full border border-white/10 px-3 py-1 text-[10px] uppercase tracking-[.18em] text-white/50">Market workspace</span></div><div className="relative mt-7 grid grid-cols-[1.3fr_.7fr] gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.2em] text-amber-300">Trade with a clearer view</p><p className="mt-3 max-w-sm text-3xl font-semibold leading-tight">Your portfolio and the market in one focused dashboard.</p><div className="mt-6 flex gap-2"><span className="rounded-full bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950">Explore dashboard</span><span className="rounded-full border border-white/15 px-4 py-2 text-xs">View markets</span></div></div><div className="space-y-3"><div className="rounded-2xl border border-white/10 bg-white/[.05] p-4"><p className="text-[10px] uppercase tracking-wider text-white/40">Portfolio balance</p><p className="mt-2 text-xl font-semibold">$24,860.40</p><p className="mt-1 text-xs text-emerald-300">+8.24% this month</p></div><div className="grid grid-cols-2 gap-2">{["BTC", "EUR", "GOLD", "AAPL"].map((symbol, index) => <span key={symbol} className="rounded-lg border border-white/10 bg-white/[.04] px-2 py-2 text-center text-[10px]"><strong>{symbol}</strong><br/><span className={index === 1 ? "text-rose-300" : "text-emerald-300"}>{index === 1 ? "−0.4%" : "+2.1%"}</span></span>)}</div></div></div></div> : <iframe className="pointer-events-none h-[620px] w-[208.333%] origin-top-left scale-[.48]" src={template.url} title={`${template.name} preview`} loading="lazy" />}</a>
      <div className="p-7"><div className="flex flex-wrap items-center justify-between gap-3"><p className={`text-xs font-bold uppercase tracking-[.2em] ${template.accent}`}>Website design</p><span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${template.workspaceReady ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200" : "border-cyan-300/30 bg-cyan-300/10 text-cyan-100"}`}>{template.workspaceReady ? "Ready to personalize" : "Preview available"}</span></div><h3 data-tour="template-card" className="mt-3 text-2xl font-bold">{template.name}</h3><p className="mt-3 min-h-12 text-sm leading-6 text-slate-300">{template.description}</p>
        <div className={`mt-6 grid gap-3 ${template.workspaceReady ? "sm:grid-cols-3" : "sm:grid-cols-1"}`}>
          {template.workspaceReady ? <button data-tour="template-preview" onClick={() => openProtected(template.id, "preview")} disabled={Boolean(busy)} className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 px-4 py-2.5 text-sm font-semibold hover:bg-white/10 disabled:opacity-60">{busy === `${template.id}-preview` ? <Loader2 className="size-4 animate-spin" /> : <Eye className="size-4" />}My Website</button> : <a href={template.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 px-4 py-2.5 text-sm font-semibold hover:bg-white/10"><Eye className="size-4" />View Template</a>}
          {template.workspaceReady && <button data-tour="template-editor" onClick={() => openProtected(template.id, "editor")} disabled={Boolean(busy)} className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-slate-200 disabled:opacity-60">{busy === `${template.id}-editor` ? <Loader2 className="size-4 animate-spin" /> : <Pencil className="size-4" />}Editor</button>}
          {template.workspaceReady && <button data-tour="template-admin" onClick={() => openProtected(template.id, "admin")} disabled={Boolean(busy)} className="inline-flex items-center justify-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-4 py-2.5 text-sm font-semibold text-emerald-200 hover:bg-emerald-400/20 disabled:opacity-60">{busy === `${template.id}-admin` ? <Loader2 className="size-4 animate-spin" /> : <Settings className="size-4" />}Generate / Open Admin</button>}
        </div>
        {ready?.id === template.id && (
          <div role="status" className="mt-3 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm text-emerald-100">
            <p>Access confirmed. Still on this page?</p>
            <button type="button" onClick={ready.open} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full bg-emerald-300 px-4 font-semibold text-slate-950">
              Open editor in new tab <ExternalLink className="size-4" />
            </button>
          </div>
        )}
        {error?.id === template.id && <p role="alert" className="mt-3 rounded-xl bg-rose-400/10 p-3 text-sm text-rose-200">{error.message}</p>}
        <a href={template.url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white">{"repositoryOnly" in template ? "Open source repository" : "Open demo website"} <ExternalLink className="size-3" /></a>
      </div></article>)}</div>
    </div>
    <Dialog open={Boolean(previewUrl)} onOpenChange={(open) => { if (!open) setPreviewUrl(null); }}>
      <DialogContent className="flex h-[min(94vh,960px)] max-w-[min(96vw,1440px)] flex-col gap-0 overflow-hidden border-white/10 bg-slate-950 p-0 text-white">
        <DialogHeader className="shrink-0 border-b border-white/10 bg-slate-950/95 px-4 py-3 pr-12 backdrop-blur sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0"><DialogTitle className="truncate text-base sm:text-lg">My Website</DialogTitle><DialogDescription className="mt-1 truncate text-slate-400">Full website preview — {previewMode} view</DialogDescription></div>
            <div className="flex shrink-0 gap-1 rounded-xl border border-white/10 bg-white/5 p-1" aria-label="Preview device size">
              {(["desktop", "tablet", "mobile"] as const).map((value) => { const Icon = value === "desktop" ? Monitor : value === "tablet" ? Tablet : Smartphone; return <button key={value} type="button" onClick={() => setPreviewMode(value)} aria-label={`${value} preview`} aria-pressed={previewMode === value} className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold capitalize transition-colors sm:px-3 ${previewMode === value ? "bg-white text-slate-950 shadow-sm" : "text-slate-400 hover:text-white"}`}><Icon className="size-3.5" />{value}</button>; })}
            </div>
          </div>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-auto bg-slate-900 p-2 sm:p-4">
          <div className={`mx-auto h-full min-h-[70vh] overflow-hidden rounded-xl bg-white shadow-xl ring-1 ring-white/10 transition-[width] duration-200 ${previewWidth}`}>
            {previewUrl && <iframe src={previewUrl} title="My Website full preview" className="size-full min-h-[70vh] border-0" />}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  </section>;
}
