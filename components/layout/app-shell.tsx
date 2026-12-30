"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { formatDay } from "@/lib/format";
import { Logo } from "@/components/brand/logo";
import { SidebarNav, currentProject } from "@/components/layout/sidebar-nav";
import { CloudPromo } from "@/components/layout/cloud-promo";
import { ProjectSwitcher, type ShellProject } from "@/components/projects/project-switcher";
import { SiteSwitcher } from "@/components/sites/site-switcher";
import { HostOffset } from "@/components/layout/host-offset";
import { ThemeWatcher } from "@/components/settings/theme-switch";
import { UserMenu } from "@/components/layout/user-menu";
import type { AvailableUpdate } from "@/lib/update-check";
import { CloseIcon, CollapseLeftPanelIcon, ExpandLeftPanelIcon, MenuIcon } from "@/components/icons";

export type ShellSite = { id: string; domain: string; dataThrough: string | null };

type AppShellProps = {
  email?: string | null;
  name?: string | null;
  image?: string | null;
  /** package.json version, shown under the user button. */
  version: string;
  /** A newer GitHub release, from the daily update check. */
  update?: AvailableUpdate | null;
  children: React.ReactNode;
  sites: ShellSite[];
  /** Every project, for the switcher and the sidebar's channel groups. */
  projects?: ShellProject[];
  showCloudPromo: boolean;
};

const PROJECT_KEY = "parallax-project";

function subscribeProject(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(PROJECT_KEY, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(PROJECT_KEY, onChange);
  };
}

function readProject() {
  try {
    return localStorage.getItem(PROJECT_KEY);
  } catch {
    return null;
  }
}

const COLLAPSED_KEY = "crawlseo-sidebar-collapsed";

function subscribeCollapsed(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(COLLAPSED_KEY, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(COLLAPSED_KEY, onChange);
  };
}

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "true";
  } catch {
    return false;
  }
}

export function AppShell({ email, name, image, version, update, children, sites, projects = [], showCloudPromo }: AppShellProps) {
  const pathname = usePathname();
  // The last project opened is remembered in this browser, for pages outside any project (a site, Settings).
  const remembered = useSyncExternalStore(subscribeProject, readProject, () => null);
  const project = currentProject(pathname, projects, remembered);
  useEffect(() => {
    if (!project || project.id === remembered) return;
    try {
      localStorage.setItem(PROJECT_KEY, project.id);
      window.dispatchEvent(new Event(PROJECT_KEY));
    } catch {
      // storage unavailable: nothing to remember
    }
  }, [project, remembered]);

  // The mobile drawer is open only on the path it was opened on, so a route change closes it.
  const [openOnPath, setOpenOnPath] = useState<string | null>(null);
  const mobileOpen = openOnPath === pathname;
  const setMobileOpen = (open: boolean) => setOpenOnPath(open ? pathname : null);
  const openMenuRef = useRef<HTMLButtonElement>(null);
  const closeMenuRef = useRef<HTMLButtonElement>(null);

  // Closing with Close, Esc or the overlay returns focus to Open menu.
  function closeMenu() {
    setOpenOnPath(null);
    openMenuRef.current?.focus();
  }

  // While the drawer is open: focus starts on Close, and Esc closes it.
  useEffect(() => {
    if (!mobileOpen) return;
    closeMenuRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      // A menu open inside the drawer (site switcher, user menu) handles its own Esc first.
      if (e.key !== "Escape" || e.defaultPrevented) return;
      setOpenOnPath(null);
      openMenuRef.current?.focus();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  // Collapsed sidebar, remembered in localStorage (expanded on the server and when storage is blocked).
  const collapsed = useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);

  function toggleCollapsed() {
    try {
      localStorage.setItem(COLLAPSED_KEY, String(!collapsed));
    } catch {
      // Storage blocked: the toggle cannot be remembered.
    }
    window.dispatchEvent(new Event(COLLAPSED_KEY));
  }

  // Status block: the open site's latest GSC day, or the latest across all sites.
  const activeId = pathname.match(/\/sites\/([^/]+)/)?.[1];
  const activeSite = sites.find((s) => s.id === activeId);
  const dataThrough = activeSite
    ? activeSite.dataThrough
    : sites.reduce<string | null>(
        (max, s) => (s.dataThrough && (!max || s.dataThrough > max) ? s.dataThrough : max),
        null
      );

  // One sidebar for both places: the desktop aside follows the collapse toggle, the mobile drawer is always open.
  // In the drawer the close button takes the place of the collapse button, in the logo row.
  const renderSidebar = (collapsed: boolean, inDrawer = false) => (
    <div className={cn("flex min-h-full flex-col gap-5 py-5", collapsed ? "px-2" : "px-3")}>
      <div className="flex flex-col gap-3.5">
        <div className={cn("flex items-center", collapsed ? "flex-col gap-3" : "justify-between")}>
          <Link
            href="/projects"
            aria-label="Parallax"
            className={cn("flex h-8 items-center text-text-strong", !collapsed && "px-2.5")}
          >
            <Logo variant={collapsed ? "mark" : "lockup"} decorative className="h-[22px]" />
          </Link>
          {inDrawer ? (
            <button
              ref={closeMenuRef}
              type="button"
              onClick={closeMenu}
              aria-label="Close menu"
              className="flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-text-strong"
            >
              <CloseIcon aria-hidden />
            </button>
          ) : (
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-hover hover:text-text-strong md:flex"
          >
            {collapsed ? (
              <ExpandLeftPanelIcon aria-hidden />
            ) : (
              <CollapseLeftPanelIcon aria-hidden />
            )}
          </button>
          )}
        </div>
        <ProjectSwitcher projects={projects} current={project} collapsed={collapsed} />
        {/* On the sites' own pages, upstream's site switcher stays: All sites, each site, Add site. */}
        {pathname.startsWith("/sites") && <SiteSwitcher sites={sites} collapsed={collapsed} />}
      </div>

      <SidebarNav sites={sites} project={project} collapsed={collapsed} />

      <div className="mt-auto flex flex-col gap-3">
        {showCloudPromo && !collapsed && <CloudPromo />}

        {!collapsed && (
          <div className="flex flex-col gap-1 border-t border-border px-2.5 pt-3 text-meta text-muted-foreground">
            <span className="mono-label">
              {dataThrough ? `GSC data through ${formatDay(dataThrough)}` : "No GSC data yet"}
            </span>
            <span className="mono-label">Search data lags 3 days</span>
          </div>
        )}

        <UserMenu name={name} email={email} image={image} version={version} update={update} collapsed={collapsed} />
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      {/* First Tab stop on every page: jumps past the sidebar to the page content. */}
      <a
        href="#main"
        className="sr-only rounded-md border border-line-strong bg-surface-panel px-3 py-2 text-body font-medium text-text-strong no-underline shadow-[var(--shadow-3)] focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60]"
      >
        Skip to content
      </a>
      <HostOffset />
      <ThemeWatcher />

      {/* Desktop sidebar */}
      <aside
        aria-label="Sidebar"
        className={cn(
          "sticky top-[var(--host-offset,0px)] z-20 hidden h-[calc(100vh-var(--host-offset,0px))] shrink-0 overflow-y-auto border-r border-sidebar-border bg-sidebar transition-[width] duration-200 md:block",
          collapsed ? "w-16" : "w-[232px]"
        )}
      >
        {renderSidebar(collapsed)}
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-overlay/50 md:hidden"
          onClick={closeMenu}
        />
      )}

      {/* Mobile drawer */}
      <aside
        id="mobile-menu"
        aria-label="Menu"
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar transition-transform duration-200 md:hidden",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
        inert={!mobileOpen}
      >
        <div className="flex-1">{renderSidebar(false, true)}</div>
      </aside>

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-[var(--host-offset,0px)] z-30 flex h-14 items-center justify-between border-b border-border bg-surface-sidebar px-3 md:hidden">
          <Link
            href="/projects"
            aria-label="Parallax"
            className="flex h-11 items-center px-2 text-text-strong"
          >
            <Logo decorative className="h-[22px]" />
          </Link>
          <button
            ref={openMenuRef}
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            aria-expanded={mobileOpen}
            aria-controls="mobile-menu"
            className="flex size-11 items-center justify-center rounded-md text-text-strong hover:bg-surface-hover"
          >
            <MenuIcon aria-hidden />
          </button>
        </header>

        {/* One page layout: the full width inside the shell's 40 px margins (--container-page), on the tinted app background. */}
        <main id="main" tabIndex={-1} className="w-full flex-1 px-5 py-6 focus:outline-none md:px-10 md:py-8">
          <div className="mx-auto w-full max-w-page">{children}</div>
        </main>
      </div>
    </div>
  );
}
