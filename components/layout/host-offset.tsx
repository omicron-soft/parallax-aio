"use client";

import { useEffect } from "react";

/**
 * When the page is pushed down from above (a host's navigation strip sets a top
 * margin on <html>), sticky and fixed bars must start below that strip. This
 * keeps the margin in --host-offset on <body>, which those bars use as their top.
 */
export function HostOffset() {
  useEffect(() => {
    const place = () => {
      const offset = Number.parseFloat(getComputedStyle(document.documentElement).marginTop) || 0;
      document.body.style.setProperty("--host-offset", `${offset}px`);
    };
    place();
    const observer = new MutationObserver(place);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
    return () => observer.disconnect();
  }, []);
  return null;
}
