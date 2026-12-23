import Link from "next/link";
import { ArrowLeft, CircleHelp } from "lucide-react";
import { LicenseGuard } from "@/components/platform/license-guard";

export const metadata = {
  title: "Banking Dashboards",
  robots: { index: false, follow: false },
};

export default function BankingDashboardsPage() {
  return (
    <LicenseGuard serviceSlug="banking-dashboards" themeClass="bg-slate-950">
      <section aria-label="Banking Dashboards" className="fixed inset-0 z-[100] flex h-dvh flex-col bg-[#07080c] text-white">
        <header className="flex shrink-0 items-center gap-3 border-b border-white/10 bg-slate-950 px-3 pb-2 pt-[max(.5rem,env(safe-area-inset-top))] sm:px-6">
          <Link href="/services" aria-label="Back to services" className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20">
            <ArrowLeft className="size-5" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="font-semibold">Banking Dashboards</h1>
            <p className="text-xs font-medium text-emerald-300">Simulation only · No real funds</p>
          </div>
          <Link href="/help/banking-dashboards" aria-label="Banking Dashboards guide" className="inline-flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-full hover:bg-white/10 sm:px-4">
            <CircleHelp className="size-5" /><span className="hidden sm:inline">Guide</span>
          </Link>
        </header>
        <iframe
          title="Banking dashboard simulations"
          className="min-h-0 w-full flex-1 border-0"
          src="https://eazytool-krypt.vercel.app/collection"
          sandbox="allow-scripts allow-same-origin"
          referrerPolicy="no-referrer"
          allow="camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'; fullscreen 'none'"
        />
      </section>
    </LicenseGuard>
  );
}
