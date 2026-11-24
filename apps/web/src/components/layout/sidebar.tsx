"use client";

/**
 * Sidebar app shell — container tipis yang memasang LIBRARY sidebar
 * (`components/sidebar/*`):
 *
 *  - `useSidebarSections` memilih sumber data per modul aktif: menu RBAC
 *    backend (`/auth/me` → `core_menus`, ter-filter per role & prefix modul)
 *    atau fallback nav lokal modul.
 *  - `SidebarMenu` merender sections (presentational, props-driven).
 *
 * Library ini reusable untuk semua modul — modul lain bisa memakai
 * `SidebarMenu` + `useSidebarSections`/`buildMenuSections` langsung.
 */
import { cn } from "@/lib/utils";
import { SidebarMenu } from "@/components/sidebar/sidebar-menu";
import { useSidebarSections } from "@/components/sidebar/use-sidebar-sections";

function SidebarInner({ onNavigate }: { onNavigate?: () => void }) {
  const { activeModule, sections, dataDriven, activeHref } =
    useSidebarSections();

  return (
    <SidebarMenu
      sections={sections}
      activeModule={activeModule}
      activeHref={activeHref}
      moduleHref={dataDriven ? null : (activeModule?.href ?? null)}
      onNavigate={onNavigate}
    />
  );
}

export function Sidebar({ className }: { className?: string }) {
  return (
    <aside
      className={cn(
        "fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-blue-900/20 bg-gradient-to-b from-blue-600 via-blue-500 to-indigo-600 lg:block print:hidden",
        className,
      )}
    >
      <SidebarInner />
    </aside>
  );
}

export function SidebarInnerExport(props: { onNavigate?: () => void }) {
  return <SidebarInner {...props} />;
}
