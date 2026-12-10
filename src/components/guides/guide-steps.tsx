"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { WebsiteGuide } from "@/lib/guides/catalog";

export function GuideSteps({ guide, onNavigate }: { guide: WebsiteGuide; onNavigate?: () => void }) {
  const [index, setIndex] = React.useState(0);
  const [restored, setRestored] = React.useState(false);
  const key = `eazytool_guide_v1:${guide.id}`;
  React.useEffect(() => {
    try {
      const stored = Number(window.sessionStorage.getItem(key));
      if (Number.isInteger(stored) && stored >= 0 && stored < guide.steps.length) setIndex(stored);
    } catch { /* Instructions still work if session storage is unavailable. */ }
    setRestored(true);
  }, [key, guide.steps.length]);
  React.useEffect(() => {
    if (restored) try { window.sessionStorage.setItem(key, String(index)); } catch { /* Optional reading position only. */ }
  }, [key, index, restored]);
  const current = guide.steps[index];

  return <div className="min-w-0 space-y-5">
    <p className="text-sm leading-6 text-muted-foreground">Complete each action in the app, then choose Next step. You can reopen this guide whenever you need it.</p>
    <nav aria-label="Guide steps" className="flex flex-wrap gap-2">{guide.steps.map((step, position) => <button key={step.title} type="button" aria-label={`Step ${position + 1}: ${step.title}`} aria-current={position === index ? "step" : undefined} onClick={() => setIndex(position)} className={`grid size-10 shrink-0 place-items-center rounded-full border text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${position === index ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent"}`}>{position + 1}</button>)}</nav>
    <section aria-live="polite" aria-atomic="true" className="min-w-0 rounded-2xl border border-primary/20 bg-primary/[0.05] p-4 sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-primary">Step {index + 1} of {guide.steps.length}</p>
      <h3 className="mt-3 break-words text-xl font-semibold leading-snug">{current.title}</h3>
      <p className="mt-3 break-words text-sm leading-7 text-muted-foreground sm:text-base">{current.body}</p>
      {current.action && <Button className="mt-5 h-auto min-h-11 max-w-full whitespace-normal py-2.5 text-left" asChild><Link href={current.action.href} onClick={onNavigate}>{current.action.label}<ArrowRight className="size-4 shrink-0" /></Link></Button>}
    </section>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Button variant="outline" disabled={index === 0} onClick={() => setIndex(value => value - 1)}><ArrowLeft className="size-4" />Back</Button>
      {index < guide.steps.length - 1 ? <Button onClick={() => setIndex(value => value + 1)}>Next step<ArrowRight className="size-4" /></Button> : <Button variant="secondary" onClick={() => setIndex(0)}><RotateCcw className="size-4" />Start again</Button>}
    </div>
    <p className="text-xs leading-5 text-muted-foreground">Your reading position is remembered for this browser tab. Use the numbered buttons to jump to any step.</p>
  </div>;
}
