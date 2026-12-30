"use client";

import { useState } from "react";

/**
 * A long table shown short: rows with MORE_ROW (show-more-row.ts) stay hidden until "Show all" opens them,
 * at once and without reloading the page.
 */
export function ShowMore({ total, shown, children }: { total: number; shown: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="group/more" data-open={open}>
      {children}
      {total > shown && (
        <div className="border-t border-border-soft px-card py-3 text-center">
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="text-small font-medium text-link">
            {open ? `Show the first ${shown}` : `Show all ${total}`}
          </button>
        </div>
      )}
    </div>
  );
}
