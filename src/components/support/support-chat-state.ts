"use client";

import { useSyncExternalStore } from "react";

let open = false;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function setSupportChatOpen(value: boolean) {
  open = value;
  listeners.forEach(listener => listener());
}
export function useSupportChatOpen() {
  return useSyncExternalStore(subscribe, () => open, () => false);
}
