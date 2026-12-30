"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { cn } from "@/lib/utils";
import { LEVELS, LEVELS_COOKIE } from "@/lib/level-filter";
import type { Importance } from "@/lib/app-store/keywords";

const LABEL: Record<Importance, string> = { core: "Core", secondary: "Secondary", exploratory: "Exploratory" };

/** Keeps the choice for a year, for every page of this browser. */
function remember(value: string): void {
  document.cookie = `${LEVELS_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * Which query levels the tables show: any of Core, Secondary, Exploratory, at least one.
 * Kept in a cookie for a year, so every page and the next visit filter the same way.
 */
export function LevelFilter({ chosen, counts }: { chosen: Importance[]; counts: Record<Importance, number> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const toggle = (level: Importance) => {
    const next = chosen.includes(level) ? chosen.filter((l) => l !== level) : [...chosen, level];
    if (!next.length) return;
    const value = LEVELS.filter((l) => next.includes(l)).join(",");
    remember(value);
    start(() => router.refresh());
  };
  return (
    <div role="group" aria-label="Query levels" aria-busy={pending} className="inline-flex rounded-md border border-border bg-surface-inset p-0.5">
      {LEVELS.map((level) => (
        <button
          key={level}
          type="button"
          aria-pressed={chosen.includes(level)}
          onClick={() => toggle(level)}
          className={cn(
            "h-7 rounded-[5px] px-2.5 text-caption font-medium whitespace-nowrap",
            chosen.includes(level) ? "bg-surface-panel text-text-strong shadow-atom-1" : "text-muted-foreground hover:text-text-strong"
          )}
        >
          {LABEL[level]} <span className="font-data text-muted-foreground">{counts[level]}</span>
        </button>
      ))}
    </div>
  );
}
