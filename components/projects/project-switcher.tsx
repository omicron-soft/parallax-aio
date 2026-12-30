"use client";

import Link from "next/link";
import { Menu } from "@base-ui/react/menu";
import { CheckIcon, ChevronsUpDownIcon, GridIcon, PlusIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

export type ShellProject = {
  id: string;
  name: string;
  web: boolean;
  mobile: boolean;
  appStore: boolean;
  googlePlay: boolean;
  siteIds: string[];
};

const ITEM_CLASS =
  "flex h-9 w-full cursor-default items-center gap-2.5 rounded-sm px-2.5 text-[13px] text-text-strong outline-none select-none data-highlighted:bg-bg-section";

/** The project switcher at the top of the sidebar: every project, all sites, and New project. */
export function ProjectSwitcher({ projects, current, collapsed = false }: { projects: ShellProject[]; current: ShellProject | null; collapsed?: boolean }) {
  const label = current?.name ?? "Projects";
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={`Project: ${label}`}
        title={collapsed ? label : undefined}
        className={cn(
          "flex items-center rounded-md border border-border bg-bg text-[13px] font-medium text-text-strong transition-colors outline-none hover:border-line-strong focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-popup-open:border-line-strong",
          collapsed ? "size-10 justify-center" : "h-[38px] w-full justify-between gap-2 px-2.5"
        )}
      >
        {collapsed ? (
          <span aria-hidden className="text-[14px] uppercase">{label.charAt(0)}</span>
        ) : (
          <>
            <span className="flex min-w-0 items-center gap-2">
              <span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded bg-brand-50 text-[11px] font-semibold text-brand-700 uppercase">
                {label.charAt(0)}
              </span>
              <span className="truncate">{label}</span>
            </span>
            <ChevronsUpDownIcon className="shrink-0 text-muted-foreground" aria-hidden />
          </>
        )}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side={collapsed ? "right" : "bottom"} align="start" sideOffset={6} className="isolate z-50 outline-none">
          <Menu.Popup className="max-h-[min(420px,var(--available-height))] w-[var(--anchor-width)] min-w-[220px] max-w-[300px] overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-[var(--shadow-3)] outline-none">
            {projects.map((p) => (
              <Menu.LinkItem key={p.id} render={<Link href={`/p/${p.id}`} />} closeOnClick aria-current={p.id === current?.id ? "page" : undefined} className={ITEM_CLASS}>
                <span aria-hidden className="flex size-4 shrink-0 items-center justify-center text-[11px] text-muted-foreground uppercase">{p.name.charAt(0)}</span>
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                {p.id === current?.id && <CheckIcon className="shrink-0 text-text-strong" aria-hidden />}
              </Menu.LinkItem>
            ))}
            <Menu.Separator className="mx-1 my-1 h-px bg-border" />
            <Menu.LinkItem render={<Link href="/projects" />} closeOnClick className={ITEM_CLASS}>
              <GridIcon className="shrink-0 text-muted-foreground" aria-hidden />
              All projects
            </Menu.LinkItem>
            <Menu.LinkItem render={<Link href="/sites" />} closeOnClick className={ITEM_CLASS}>
              <GridIcon className="shrink-0 text-muted-foreground" aria-hidden />
              All sites
            </Menu.LinkItem>
            <Menu.LinkItem render={<Link href="/projects/new" />} closeOnClick className={ITEM_CLASS}>
              <PlusIcon className="shrink-0 text-muted-foreground" aria-hidden />
              New project
            </Menu.LinkItem>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
