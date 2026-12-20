"use client";
import * as React from "react";
import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { demoSupportRequest } from "@/lib/banking/client";
import type { DemoChatSnapshot } from "@/lib/banking/demo-support-types";

export function DemoSupportLink() {
  const [unread, setUnread] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    const refresh = async () => { if (document.visibilityState === "hidden") return; try { const data = await demoSupportRequest<DemoChatSnapshot>("?summary=1"); if (live) setUnread(data.unread); } catch { /* Opening the inbox shows connection errors without interrupting the dashboard. */ } };
    void refresh(); const timer = window.setInterval(() => void refresh(), 15000);
    return () => { live = false; window.clearInterval(timer); };
  }, []);
  return <Link href="/platform/banking-platform/support" className="inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium hover:bg-muted"><MessageCircle className="size-3.5"/>Demo support inbox{unread && <span aria-label="Unread demo messages" className="size-2 rounded-full bg-cyan-500"/>}</Link>;
}
