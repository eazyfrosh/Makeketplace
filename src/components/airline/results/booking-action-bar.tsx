"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Reserve the actual height, including wrapped text and browser text zoom. */
export function BookingActionBar({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--flight-booking-action-height", `${element.getBoundingClientRect().height}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--flight-booking-action-height");
    };
  }, []);

  return <>
    <div className="flight-booking-space" aria-hidden="true" />
    <div ref={ref} data-flight-booking-action className="flight-booking-action fixed inset-x-0 z-[60] border-t border-black/10 bg-white/95 p-3 shadow-[0_-8px_30px_-16px_rgba(0,0,0,.4)] backdrop-blur dark:border-white/10 dark:bg-neutral-900/95 sm:p-4">
      {children}
    </div>
  </>;
}
