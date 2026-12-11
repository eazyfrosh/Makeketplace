"use client";

import * as React from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { ArrowLeft, ArrowRight, LocateFixed, MousePointer2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getPointingTour, type PointingTour } from "@/lib/guides/tours";
import { placeTourBubble, type TourRect, type TourViewport } from "@/lib/guides/tour-layout";
import { registerGuideDialog, useGuideDialogOpen } from "./guide-dialog-state";

interface TourControls { available: boolean; active: boolean; start: () => void; stop: () => void }
const TourContext = React.createContext<TourControls>({ available: false, active: false, start() {}, stop() {} });
export const usePointingTour = () => React.useContext(TourContext);

function visibleTarget(selectors: string[]): HTMLElement | null {
  for (const selector of selectors) for (const node of document.querySelectorAll<HTMLElement>(selector)) {
    if (node.closest("[data-pointing-tour]")) continue;
    const rect = node.getBoundingClientRect(); const style = window.getComputedStyle(node);
    if (rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none") return node;
  }
  return null;
}
function viewport(): TourViewport {
  const visual = window.visualViewport;
  return { width: visual?.width ?? window.innerWidth, height: visual?.height ?? window.innerHeight, left: visual?.offsetLeft ?? 0, top: visual?.offsetTop ?? 0 };
}

export function PointingTourProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const available = Boolean(getPointingTour(pathname));
  const [active, setActive] = React.useState<{ tour: PointingTour; index: number } | null>(null);
  const returnFocus = React.useRef<HTMLElement | null>(null);
  const pendingLink = React.useRef<string | null>(null);
  const previousPath = React.useRef(pathname);
  const shownTours = React.useRef(new Set<string>());
  const guideDialogOpen = useGuideDialogOpen();
  const markShown = React.useCallback((id: string) => {
    shownTours.current.add(id);
    try { window.localStorage.setItem(`eazytool_pointing_auto_v1:${id}`, "shown"); } catch { /* Remember for this page session when storage is unavailable. */ }
  }, []);
  const stop = React.useCallback(() => {
    setActive(null); pendingLink.current = null;
    window.requestAnimationFrame(() => {
      const target = returnFocus.current?.isConnected ? returnFocus.current : document.querySelector<HTMLElement>('[data-tour-start], header button[aria-label^="Open help:"]');
      target?.focus({ preventScroll: true });
    });
  }, []);
  const start = React.useCallback(() => {
    const tour = getPointingTour(pathname); if (!tour) return;
    markShown(tour.id);
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    let index = 0;
    try { const saved = Number(window.sessionStorage.getItem(`eazytool_pointing_v1:${tour.id}`)); if (Number.isInteger(saved) && saved >= 0 && saved < tour.steps.length) index = saved; } catch { /* Optional reading position. */ }
    pendingLink.current = null;
    setActive({ tour, index });
  }, [pathname, markShown]);
  const isActive = active !== null;
  React.useEffect(() => isActive ? registerGuideDialog() : undefined, [isActive]);
  React.useEffect(() => {
    if (!active) return;
    try { window.sessionStorage.setItem(`eazytool_pointing_v1:${active.tour.id}`, String(active.index)); } catch { /* Tour still works without storage. */ }
  }, [active]);
  React.useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    if (!active) return;
    const next = pendingLink.current === pathname ? getPointingTour(pathname) : undefined;
    pendingLink.current = null;
    if (next) { markShown(next.id); setActive({ tour: next, index: 0 }); } else stop();
  }, [pathname, active, stop, markShown]);
  React.useEffect(() => {
    const tour = getPointingTour(pathname);
    if (!tour || isActive || guideDialogOpen || shownTours.current.has(tour.id)) return;
    try { if (window.localStorage.getItem(`eazytool_pointing_auto_v1:${tour.id}`) === "shown") return; } catch { /* The in-memory set still prevents repeated prompts. */ }
    let interval: number | undefined;
    const beginWhenReady = () => {
      // Let loading, consent/preferences dialogs and active typing finish first.
      // Only point at a real, enabled control; never perform its action.
      if (document.hidden || document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]')) return;
      if (document.activeElement?.matches('input, textarea, select, [contenteditable="true"], [role="textbox"]')) return;
      const target = visibleTarget(tour.steps[0].targets);
      if (!target || target.matches(':disabled, [aria-disabled="true"]')) return;
      if (interval !== undefined) window.clearInterval(interval);
      start();
    };
    const delay = window.setTimeout(() => {
      interval = window.setInterval(beginWhenReady, 400);
      beginWhenReady();
    }, 1000);
    return () => { window.clearTimeout(delay); if (interval !== undefined) window.clearInterval(interval); };
  }, [pathname, isActive, guideDialogOpen, start]);
  const move = React.useCallback((index: number) => { pendingLink.current = null; setActive(current => current ? { ...current, index: Math.max(0, Math.min(index, current.tour.steps.length - 1)) } : null); }, []);
  return <TourContext.Provider value={{ available, active: isActive, start, stop }}>{children}{active && <TourOverlay tour={active.tour} index={active.index} move={move} stop={stop} follow={path => { pendingLink.current = path; }} />}</TourContext.Provider>;
}

function TourOverlay({ tour, index, move, stop, follow }: { tour: PointingTour; index: number; move: (index: number) => void; stop: () => void; follow: (path: string) => void }) {
  const step = tour.steps[index];
  const [rect, setRect] = React.useState<TourRect | null>(null);
  const [view, setView] = React.useState<TourViewport>(() => viewport());
  const [bubbleHeight, setBubbleHeight] = React.useState(300);
  const [disabled, setDisabled] = React.useState(false);
  const [expanded, setExpanded] = React.useState(false);
  const target = React.useRef<HTMLElement | null>(null);
  const bubble = React.useRef<HTMLDivElement | null>(null);
  const heading = React.useRef<HTMLHeadingElement | null>(null);
  React.useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [tour.id, index]);
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); stop(); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [stop]);
  React.useEffect(() => {
    const node = bubble.current; if (!node) return;
    const measure = () => setBubbleHeight(node.getBoundingClientRect().height);
    const observer = new ResizeObserver(measure); observer.observe(node); measure();
    return () => observer.disconnect();
  }, []);
  React.useEffect(() => {
    let frame = 0; let scrolled: HTMLElement | null = null;
    target.current = null; setRect(null);
    const measure = () => {
      frame = 0;
      const node = visibleTarget(step.targets); target.current = node;
      const currentView = viewport();
      setView(previous => JSON.stringify(previous) === JSON.stringify(currentView) ? previous : currentView);
      if (!node) { setRect(null); setDisabled(false); setExpanded(false); return; }
      if (scrolled !== node) {
        scrolled = node;
        const bounds = node.getBoundingClientRect();
        if (bounds.top < (currentView.top ?? 0) + 90 || bounds.bottom > (currentView.top ?? 0) + currentView.height - 160) node.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      }
      const bounds = node.getBoundingClientRect();
      const next = { x: bounds.left, y: bounds.top, width: bounds.width, height: bounds.height };
      setRect(previous => previous && Object.keys(next).every(key => Math.abs(previous[key as keyof TourRect] - next[key as keyof TourRect]) < 0.5) ? previous : next);
      setDisabled(node.matches(":disabled, [aria-disabled=true]"));
      const popup = node.parentElement?.querySelector<HTMLElement>('[role="listbox"], [role="menu"], input[placeholder="Search city, airport, or code"]');
      setExpanded(node.getAttribute("aria-expanded") === "true" || Boolean(popup && popup.getBoundingClientRect().height > 0));
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(measure); };
    const observer = new MutationObserver(records => { if (records.some(record => !(record.target instanceof Element && record.target.closest("[data-pointing-tour]")))) schedule(); });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class", "hidden", "open", "disabled", "aria-expanded"] });
    const resize = new ResizeObserver(schedule); resize.observe(document.documentElement);
    const interval = window.setInterval(schedule, 350);
    window.addEventListener("scroll", schedule, true); window.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("resize", schedule); window.visualViewport?.addEventListener("scroll", schedule);
    const onClick = (event: MouseEvent) => {
      const node = target.current;
      if (!node || !(event.target instanceof Node) || !node.contains(event.target) || node.matches(":disabled, [aria-disabled=true]")) return;
      if (step.followLink) {
        const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
        if (link instanceof HTMLAnchorElement && link.origin === window.location.origin && !event.ctrlKey && !event.metaKey && link.target !== "_blank") follow(link.pathname);
      }
      if (step.advanceOnClick && node.matches("button, [role=tab]") && index < tour.steps.length - 1) window.requestAnimationFrame(() => move(index + 1));
    };
    document.addEventListener("click", onClick, true); schedule();
    return () => {
      observer.disconnect(); resize.disconnect(); window.clearInterval(interval); if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, true); window.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("resize", schedule); window.visualViewport?.removeEventListener("scroll", schedule);
      document.removeEventListener("click", onClick, true);
    };
  }, [step, index, tour.steps.length, move, follow]);

  const layout = placeTourBubble(rect, view, bubbleHeight, expanded);
  const hole = layout.highlight;
  const focusTarget = () => {
    const node = target.current;
    const focusable = node?.matches("input, textarea, select, button, a[href], [tabindex]") ? node : node?.querySelector<HTMLElement>("input, textarea, select, button, a[href], [tabindex]");
    focusable?.focus({ preventScroll: true });
  };
  return createPortal(<div data-pointing-tour="true" className="pointer-events-none fixed inset-0 z-[150] print:hidden">
    <div aria-hidden="true" className="absolute inset-0">{hole ? <>
      <div className="absolute left-0 right-0 top-0 bg-black/45" style={{ height: hole.y }} />
      <div className="absolute left-0 bg-black/45" style={{ top: hole.y, width: hole.x, height: hole.height }} />
      <div className="absolute right-0 bg-black/45" style={{ top: hole.y, left: hole.x + hole.width, height: hole.height }} />
      <div className="absolute bottom-0 left-0 right-0 bg-black/45" style={{ top: hole.y + hole.height }} />
      <div data-tour-highlight className="absolute rounded-xl border-2 border-cyan-300 shadow-[0_0_0_3px_rgba(99,102,241,.65),0_0_28px_rgba(34,211,238,.45)]" style={{ left: hole.x, top: hole.y, width: hole.width, height: hole.height }} />
    </> : <div className="absolute inset-0 bg-black/35" />}</div>
    {layout.arrow && <svg aria-hidden="true" data-tour-arrow className="absolute inset-0 size-full overflow-visible"><defs><marker id="pointing-arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8" fill="#67e8f9" /></marker></defs><line x1={layout.arrow.fromX} y1={layout.arrow.fromY} x2={layout.arrow.toX} y2={layout.arrow.toY} stroke="#67e8f9" strokeWidth="3" markerEnd="url(#pointing-arrow)" /></svg>}
    <div ref={bubble} role="dialog" aria-modal="false" aria-labelledby="pointing-tour-title" aria-describedby="pointing-tour-body" className="pointer-events-auto fixed overflow-y-auto rounded-2xl border border-cyan-300/35 bg-slate-950 p-4 text-slate-100 shadow-2xl" style={{ left: layout.x, top: layout.y, width: layout.width, maxHeight: layout.maxHeight }}>
      <div className="flex items-center justify-between gap-3"><p className="flex items-center gap-2 text-xs font-semibold text-cyan-200"><MousePointer2 className="size-4" />Step {index + 1} of {tour.steps.length}</p><button type="button" onClick={stop} aria-label="Exit pointing tour" className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-cyan-200"><X className="size-4" /></button></div>
      <h2 id="pointing-tour-title" ref={heading} tabIndex={-1} className="mt-2 text-lg font-semibold leading-snug outline-none">{step.title}</h2>
      <p id="pointing-tour-body" className="mt-2 text-sm leading-6 text-slate-300">{step.body}</p>
      {!rect && <p role="status" className="mt-3 rounded-xl bg-amber-400/10 p-3 text-xs leading-5 text-amber-200">Waiting for this control. Complete the previous action or open its section. You can go back, skip this step or exit.</p>}
      {disabled && <p role="status" className="mt-3 text-xs leading-5 text-amber-200">This control is currently disabled. Complete its required fields or wait for setup before using it.</p>}
      {rect && <button type="button" className="mt-3 inline-flex min-h-9 items-center gap-2 text-xs font-medium text-cyan-200 underline underline-offset-4" onClick={focusTarget}><LocateFixed className="size-3.5" />Focus highlighted control</button>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><Button size="sm" variant="outline" className="border-white/20 bg-transparent text-white hover:bg-white/10" disabled={index === 0} onClick={() => move(index - 1)}><ArrowLeft className="size-3.5" />Back</Button>{index < tour.steps.length - 1 ? <Button size="sm" onClick={() => move(index + 1)}>{rect ? "Next step" : "Skip this step"}<ArrowRight className="size-3.5" /></Button> : <Button size="sm" onClick={stop}>Finish tour</Button>}</div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs"><button type="button" onClick={() => move(0)} className="min-h-8 text-slate-300 underline underline-offset-4">Start again</button><button type="button" onClick={stop} className="min-h-8 text-slate-300 underline underline-offset-4">Skip guide</button><Link href={`/help/${tour.guideId}`} onClick={stop} className="min-h-8 content-center text-cyan-200 underline underline-offset-4">Read full guide</Link></div>
    </div>
  </div>, document.body);
}
