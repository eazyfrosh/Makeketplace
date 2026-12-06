"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/auth-context";
import { getAuthHeaders } from "@/lib/licensing/client-auth";
import { includesSubscriptionTool, type SubscriptionAccessStatus } from "@/lib/subscriptions/presentation";

interface SubscriptionContextValue {
  status: SubscriptionAccessStatus | null;
  checking: boolean;
  error: boolean;
  refresh: () => void;
  hasToolAccess: (slug: string) => boolean;
}
const SubscriptionContext = React.createContext<SubscriptionContextValue | null>(null);

export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const uid = user?.uid;
  const pathname = usePathname();
  const [revision, setRevision] = React.useState(0);
  const [snapshot, setSnapshot] = React.useState<{ uid: string; status: SubscriptionAccessStatus | null; checking: boolean; error: boolean } | null>(null);
  const refresh = React.useCallback(() => setRevision(value => value + 1), []);

  React.useEffect(() => {
    if (authLoading || !uid) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12_000);
    let current = true;
    setSnapshot(previous => ({ uid, status: previous?.uid === uid ? previous.status : null, checking: true, error: false }));
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const response = await fetch("/api/subscriptions/status", { headers, cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("STATUS_UNAVAILABLE");
        const status = await response.json() as SubscriptionAccessStatus;
        if (current) setSnapshot({ uid, status, checking: false, error: false });
      } catch {
        if (current) setSnapshot({ uid, status: null, checking: false, error: true });
      } finally { window.clearTimeout(timeout); }
    })();
    return () => { current = false; window.clearTimeout(timeout); controller.abort(); };
  }, [uid, authLoading, pathname, revision]);

  React.useEffect(() => {
    if (!uid) return;
    const onFocus = () => { if (document.visibilityState === "visible") refresh(); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [uid, refresh]);

  const status = uid && snapshot?.uid === uid ? snapshot.status : null;
  React.useEffect(() => {
    if (!status?.isSubscribed || !status.expiresAt) return;
    const remaining = Date.parse(status.expiresAt) - Date.now();
    if (!Number.isFinite(remaining)) return;
    const timer = window.setTimeout(refresh, Math.min(Math.max(remaining + 1, 1), 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [status, refresh]);

  const checking = authLoading || Boolean(uid && (snapshot?.uid !== uid || snapshot.checking));
  const value = React.useMemo(() => ({ status, checking, error: Boolean(uid && snapshot?.uid === uid && snapshot.error), refresh,
    hasToolAccess: (slug: string) => includesSubscriptionTool(status, slug) }), [status, checking, uid, snapshot, refresh]);
  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>;
}

export function useSubscriptionStatus() {
  const context = React.useContext(SubscriptionContext);
  if (!context) throw new Error("SubscriptionProvider is required.");
  return context;
}
