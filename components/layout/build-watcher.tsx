"use client";

import { useEffect, useState } from "react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";

const EVERY = 5 * 60_000;

/**
 * Notices a release while the page is open. Its forms call the server actions of
 * the build that rendered it, and a newer server no longer knows them, so a tap
 * would do nothing. When the tab comes back into view, or right after a form is
 * sent, a newer build reloads the page; found on the regular check, it shows a banner.
 */
export function BuildWatcher({ build }: { build: string }) {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const check = async (reload: boolean) => {
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        if (!res.ok) return;
        const now = ((await res.json()) as { build?: string }).build;
        if (cancelled || !now || now === build) return;
        if (reload) window.location.reload();
        else setStale(true);
      } catch {
        // offline or restarting: try again on the next occasion
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void check(true);
    };
    // A form sent from an outdated page fails on the server; reloading loses nothing and makes the next tap work.
    const onSubmit = () => void check(true);
    document.addEventListener("visibilitychange", onVisible);
    document.addEventListener("submit", onSubmit, true);
    const timer = window.setInterval(() => void check(false), EVERY);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("submit", onSubmit, true);
      window.clearInterval(timer);
    };
  }, [build]);
  if (!stale) return null;
  return (
    <Banner tone="warning" strip action={<Button size="sm" variant="secondary" onClick={() => window.location.reload()}>Reload</Button>}>
      Parallax was updated. Reload the page so its buttons work again.
    </Banner>
  );
}
