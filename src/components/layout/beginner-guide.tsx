"use client";

import { usePathname } from "next/navigation";
import { GuideLauncher } from "@/components/guides/guide-launcher";
import { guideForPath } from "@/lib/guides/catalog";

export function BeginnerGuide() {
  const pathname = usePathname();
  const guide = guideForPath(pathname);
  return <GuideLauncher guideId={guide?.id ?? "getting-started"} compact />;
}
