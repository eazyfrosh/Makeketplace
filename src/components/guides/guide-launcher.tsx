"use client";

import * as React from "react";
import Link from "next/link";
import { BookOpen, CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { getWebsiteGuide } from "@/lib/guides/catalog";
import { GuideSteps } from "./guide-steps";
import { registerGuideDialog } from "./guide-dialog-state";
import { usePointingTour } from "./pointing-tour-provider";
import { MousePointer2 } from "lucide-react";

export function GuideLauncher({ guideId, compact = false }: { guideId: string; compact?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const pointing = usePointingTour();
  const startAfterClose = React.useRef(false);
  React.useEffect(() => open ? registerGuideDialog() : undefined, [open]);
  const guide = getWebsiteGuide(guideId);
  if (!guide) return null;
  return <Dialog open={open} onOpenChange={value => { if (value && pointing.active) pointing.stop(); setOpen(value); }}>
    <DialogTrigger asChild><Button variant={compact ? "ghost" : "outline"} size="sm" className="shrink-0 gap-2 print:hidden" aria-label={compact ? `Open help: ${guide.title}` : `Show steps: ${guide.title}`}>
      {compact ? <CircleHelp className="size-4 text-primary" /> : <BookOpen className="size-4 text-primary" />}<span className={compact ? "hidden min-[360px]:inline" : ""}>{compact ? "Help" : "Show steps"}</span>
    </Button></DialogTrigger>
    <DialogContent overlayClassName="z-[110]" className="z-[120] max-h-[88dvh] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto bg-background p-4 sm:p-6" onCloseAutoFocus={event => { if (startAfterClose.current) { event.preventDefault(); startAfterClose.current = false; pointing.start(); } }}>
      <DialogHeader className="pr-7 text-left"><DialogTitle className="text-xl leading-snug sm:text-2xl">{guide.title}</DialogTitle><DialogDescription className="leading-6">{guide.description}</DialogDescription></DialogHeader>
      {pointing.available && <Button onClick={() => { startAfterClose.current = true; setOpen(false); }} className="h-auto min-h-11 whitespace-normal py-3"><MousePointer2 className="size-4" />Show me where to click</Button>}
      <GuideSteps key={guide.id} guide={guide} onNavigate={() => setOpen(false)} />
      <div className="flex flex-wrap justify-between gap-3 border-t pt-4 text-sm"><Link href="/help" onClick={() => setOpen(false)} className="font-medium text-primary underline underline-offset-4">Browse all step-by-step guides</Link><Link href="/contact" onClick={() => setOpen(false)} className="text-muted-foreground underline underline-offset-4">Contact support</Link></div>
    </DialogContent>
  </Dialog>;
}
