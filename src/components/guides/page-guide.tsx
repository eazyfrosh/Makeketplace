"use client";

import { usePathname } from "next/navigation";
import { BookOpen } from "lucide-react";
import { guideForPath } from "@/lib/guides/catalog";
import { GuideLauncher } from "./guide-launcher";
import { usePointingTour } from "./pointing-tour-provider";
import { Button } from "@/components/ui/button";
import { MousePointer2 } from "lucide-react";

export function PageGuide() {
  const pathname = usePathname();
  const pointing = usePointingTour();
  const guide = guideForPath(pathname);
  if (!guide) return null;
  return <div className="mx-auto w-full max-w-7xl px-3 pt-4 print:hidden sm:px-6 lg:px-8">
    <aside aria-label="How to use this page" className="flex flex-col gap-3 rounded-2xl border border-primary/20 bg-primary/[0.05] p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
      <div className="flex min-w-0 items-start gap-2.5"><BookOpen className="mt-0.5 size-4 shrink-0 text-primary" /><div className="min-w-0"><p className="text-xs font-medium text-muted-foreground">How to use this page</p><p className="mt-0.5 break-words text-sm font-semibold">{guide.title}</p></div></div>
      <div className="flex flex-wrap gap-2 self-start sm:self-auto">{pointing.available && <Button data-tour-start size="sm" onClick={pointing.start}><MousePointer2 className="size-4" />Start pointing tour</Button>}<GuideLauncher guideId={guide.id} /></div>
    </aside>
  </div>;
}
