"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { useSubscriptionStatus } from "@/context/subscription-context";
import { getServiceBySlug } from "@/lib/data/services";
import { subscriptionServiceHref } from "@/lib/subscriptions/presentation";

export function BuyNowButton({ serviceSlug, size = "default", variant = "default", className, fallbackHref = "/pricing", fallbackLabel = "Get access" }: {
  serviceSlug?: string;
  serviceName?: string;
  priceCents?: number;
  size?: "default" | "sm" | "lg";
  variant?: "default" | "secondary";
  className?: string;
  fallbackHref?: string;
  fallbackLabel?: string;
}) {
  const { checking, error, refresh, hasToolAccess } = useSubscriptionStatus();
  const service = serviceSlug ? getServiceBySlug(serviceSlug) : undefined;
  if (service?.comingSoon) return <Button data-tour="service-open" size={size} variant={variant} className={className} disabled>Coming soon</Button>;
  if (checking) return <Button data-tour="service-open" size={size} variant={variant} className={className} disabled>Checking access…</Button>;
  if (error) return <Button data-tour="service-open" size={size} variant={variant} className={className} onClick={refresh}>Check access again</Button>;
  const allowed = Boolean(service && hasToolAccess(service.slug));
  return <Button data-tour="service-open" size={size} variant={variant} className={className} asChild><Link href={allowed && service ? subscriptionServiceHref(service) : fallbackHref}>{allowed ? "Open service" : fallbackLabel}</Link></Button>;
}
