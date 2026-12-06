import type { Subscription, SubscriptionPlan } from "@/types/subscriptions";

export interface SubscriptionAccessStatus {
  isSubscribed: boolean;
  isAdmin: boolean;
  planName: string | null;
  expiresAt: string | null;
  includedTools: string[];
}

export function subscriptionAccessStatus(subscription: Subscription | null, plan: SubscriptionPlan | null, role: string, now = Date.now()): SubscriptionAccessStatus {
  const isSubscribed = Boolean(subscription && plan && ["active", "non_renewing"].includes(subscription.status) &&
    (!subscription.expiresAt || Date.parse(subscription.expiresAt) >= now));
  return {
    isSubscribed,
    isAdmin: role === "admin",
    planName: isSubscribed ? plan!.name : null,
    expiresAt: isSubscribed ? subscription!.expiresAt : null,
    includedTools: isSubscribed ? plan!.includedTools : [],
  };
}

export function includesSubscriptionTool(status: SubscriptionAccessStatus | null, slug: string) {
  return Boolean(status && (status.isAdmin || status.isSubscribed &&
    (!status.expiresAt || Date.parse(status.expiresAt) >= Date.now()) &&
    (status.includedTools.includes("*") || status.includedTools.includes(slug))));
}

/** Website Builder's catalog is internal; never send members to a raw SSO URL. */
export function subscriptionServiceHref(service: { slug: string; accessUrl: string }) {
  if (service.slug === "premium-templates") return "/services/premium-templates#templates";
  return service.accessUrl.startsWith("/") && !service.accessUrl.startsWith("//") ? service.accessUrl : `/services/${service.slug}`;
}
