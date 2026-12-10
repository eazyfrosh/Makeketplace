"use client";

import { useSyncExternalStore } from "react";

let openCount = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** Keep promotional prompts quiet while the user is reading instructions. */
export function registerGuideDialog() {
  openCount += 1;
  notify();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    openCount = Math.max(0, openCount - 1);
    notify();
  };
}
export function useGuideDialogOpen() { return useSyncExternalStore(subscribe, () => openCount > 0, () => false); }
