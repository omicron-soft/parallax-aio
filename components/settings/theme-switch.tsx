"use client";

import { useEffect, useSyncExternalStore } from "react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { applyTheme, THEME_KEY, type ThemeChoice } from "@/lib/theme";

function stored(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

const CHANGED = "parallax-theme-change";

// The stored choice is an external store: other tabs change it through "storage", this one through CHANGED.
function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

/** Light, dark or the system setting, remembered in this browser. */
export function ThemeSwitch() {
  const choice = useSyncExternalStore<ThemeChoice>(subscribe, stored, () => "system");
  return (
    <SegmentedControl
      label="Theme"
      value={choice}
      segments={[
        { value: "light", label: "Light" },
        { value: "dark", label: "Dark" },
        { value: "system", label: "System" },
      ]}
      onChange={(next) => {
        try {
          if (next === "system") localStorage.removeItem(THEME_KEY);
          else localStorage.setItem(THEME_KEY, next);
        } catch {
          // storage unavailable: the choice lasts for this page only
        }
        applyTheme(next);
        window.dispatchEvent(new Event(CHANGED));
      }}
    />
  );
}

/** Follows the system setting while the choice is System. */
export function ThemeWatcher() {
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (stored() === "system") applyTheme("system");
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return null;
}
