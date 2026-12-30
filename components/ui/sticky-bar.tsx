import { cn } from "@/lib/utils";

/**
 * A translucent bar that stays at the top while the page scrolls: under the
 * mobile top bar on small screens, at the top on wide ones, and in both cases
 * below a host's navigation strip (--host-offset, see components/layout/host-offset.tsx).
 */
export function StickyBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "sticky top-[calc(3.5rem+var(--host-offset,0px))] z-20 -mx-5 mb-5 border-b border-border/70 bg-surface-app/75 px-5 py-2.5 backdrop-blur-md md:top-[var(--host-offset,0px)] md:-mx-10 md:px-10",
        className
      )}
    >
      {children}
    </div>
  );
}
