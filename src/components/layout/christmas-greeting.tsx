"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import styles from "./christmas-greeting.module.css";

function Ornaments() {
  return (
    <svg aria-hidden="true" viewBox="0 0 160 76" className={styles.ornaments}>
      {([[16, 26, 8], [55, 46, 19], [104, 22, 13], [143, 39, 6]] as const).map(([x, y, r]) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <path d="M0 -50V0" stroke="#f6d491" strokeWidth=".8" />
          <g transform={`scale(${r / 20})`}>
            <path fill="#f3b453" d="M0-20 5-6 19-6 8 3 12 16 0 8-12 16-8 3-19-6-5-6Z" />
            <path fill="#fff1bb" d="M0 0V-20L5-6ZM0 0 19-6 8 3ZM0 0 12 16 0 8ZM0 0-12 16-8 3ZM0 0-19-6-5-6Z" />
          </g>
        </g>
      ))}
      <path className={styles.star} fill="#fff5cb" d="M33 6l2 7 6 2-6 2-2 7-2-7-6-2 6-2zm54 38 2 7 7 2-7 2-2 7-2-7-7-2 7-2zm38-32 1 4 4 1-4 1-1 4-1-4-4-1 4-1z" />
    </svg>
  );
}

export function ChristmasGreeting({ hidden }: { hidden: boolean }) {
  const [key, setKey] = useState("");
  useEffect(() => {
    const now = new Date();
    const newYear = now.getMonth() === 0 && now.getDate() === 1;
    if (!newYear && !(now.getMonth() === 11 && now.getDate() >= 20)) return;
    const storageKey = "eazytool-season-" + (now.getFullYear() - Number(newYear));
    try {
      if (localStorage.getItem(storageKey)) return;
    } catch { /* Storage may be disabled. */ }
    setKey(storageKey);
  }, []);

  if (!key || hidden) return null;
  function dismiss() {
    setKey("");
    try { localStorage.setItem(key, "dismissed"); } catch { /* Dismiss for this visit. */ }
  }
  return (
    <aside aria-label="Season’s greetings" className={styles.banner}>
      <Ornaments />
      <div className={styles.copy}>
        <strong>Season’s Greetings</strong>
        <span>From all of us at EazyTool, may your holidays be filled with joy and peace.</span>
      </div>
      <Ornaments />
      <button type="button" aria-label="Dismiss holiday greeting" onClick={dismiss}><X size={18} /></button>
    </aside>
  );
}
