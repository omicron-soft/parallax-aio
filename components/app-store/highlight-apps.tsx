"use client";

import { useRef } from "react";

const ON = ["ring-2", "ring-brand-500"];
const OFF = ["opacity-30"];

/**
 * Hovering or focusing an app icon (an element with data-app) outlines every icon
 * of the same app inside, and dims the others, to show how often it appears.
 */
export function HighlightApps({ children, className }: { children: React.ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const show = (id: string | null) => {
    for (const el of box.current?.querySelectorAll<HTMLElement>("[data-app]") ?? []) {
      const match = id !== null && el.dataset.app === id;
      el.classList.toggle(ON[0], match);
      el.classList.toggle(ON[1], match);
      el.classList.toggle(OFF[0], id !== null && !match);
    }
  };
  const from = (e: React.SyntheticEvent) => (e.target as HTMLElement).closest<HTMLElement>("[data-app]")?.dataset.app ?? null;
  return (
    <div
      ref={box}
      className={className}
      onMouseOver={(e) => show(from(e))}
      onMouseLeave={() => show(null)}
      onFocus={(e) => show(from(e))}
      onBlur={() => show(null)}
    >
      {children}
    </div>
  );
}
