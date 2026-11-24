"use client";

/**
 * SidebarMenu — komponen presentational library sidebar (module-agnostic,
 * dipakai semua modul). Murni props-driven: sections + konteks modul +
 * user — TIDAK membaca store/api sendiri; pemilihan sumber data (menu RBAC
 * backend vs nav lokal) oleh `useSidebarSections` di container.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { LayoutGrid } from "@/components/icons";
import { Skeleton } from "@/components/ui/skeleton";
import { BrandMark } from "@/components/brand-logo";
import { MENU_ICON_FALLBACK } from "@/components/sidebar/menu-icons";
import type {
  SidebarModuleContext,
  SidebarSection,
} from "@/components/sidebar/types";
import { useAuthStore } from "@/stores/auth-store";
import { useHydrated } from "@/hooks/use-hydrated";
import { cn } from "@/lib/utils";

export interface SidebarMenuProps {
  /** Sections terpilih (menu RBAC backend atau fallback nav lokal). */
  sections: SidebarSection[];
  /** Konteks modul aktif — null = render brand aplikasi. */
  activeModule: SidebarModuleContext | null;
  /** href item aktif (match terpanjang, data-driven) — null pada fallback. */
  activeHref: string | null;
  /** href landing modul aktif (exact-match rule untuk fallback lokal). */
  moduleHref: string | null;
  /** Tutup drawer mobile setelah navigasi (opsional). */
  onNavigate?: () => void;
}

/** Header brand modul — HANYA nama modul (refactor: subteks
 * "NexiERP Module" dihapus atas permintaan pemilik). */

export function SidebarMenu({
  sections,
  activeModule,
  activeHref,
  moduleHref,
  onNavigate,
}: SidebarMenuProps) {
  const pathname = usePathname();
  const user = useAuthStore((s) => s.user);
  const hydrated = useHydrated();

  return (
    <div className="flex h-full flex-col bg-gradient-to-b from-blue-600 via-blue-500 to-indigo-600 text-white">
      {/* Brand modul */}
      <div className="flex items-center gap-2.5 border-b border-white/15 px-5 py-3">
        {activeModule ? (
          <>
            <span
              className={cn(
                "flex size-9 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm ring-1 ring-white/30",
                activeModule.tone,
              )}
            >
              <activeModule.icon className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-white">
                {activeModule.name}
              </p>
            </div>
          </>
        ) : (
          <>
            <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-white to-sky-200 p-1 shadow-sm ring-1 ring-white/40">
              <BrandMark className="size-full" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-white">
                Nexi<span className="text-sky-300">ERP</span>
              </p>
              <p className="truncate text-[11px] text-blue-100">Semua Modul</p>
            </div>
          </>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-4 py-4 [&::-webkit-scrollbar-thumb]:bg-white/25 [&::-webkit-scrollbar-thumb:hover]:bg-white/40 [&::-webkit-scrollbar-track]:bg-transparent">
        {sections.map((section) => (
          <div key={section.label}>
            <p className="mb-1.5 px-2 text-[10px] font-semibold tracking-widest text-blue-200 uppercase">
              {section.label}
            </p>
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const Icon: LucideIcon = item.icon ?? MENU_ICON_FALLBACK;
                // Menu RBAC → aktif pada match TERPANJANG (exact / prefix);
                // fallback nav lokal → item home modul (href = moduleHref)
                // hanya aktif pada exact match.
                const active =
                  activeHref !== null
                    ? item.href === activeHref
                    : pathname === item.href ||
                      (item.href !== moduleHref &&
                        pathname.startsWith(item.href + "/"));
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      className={cn(
                        "group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
                        active
                          ? "bg-white/20 font-medium text-white shadow-sm"
                          : "text-blue-100 hover:bg-white/10 hover:text-white",
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId="sidebar-active"
                          className="absolute top-1 bottom-1 -left-2 w-1 rounded-full bg-white"
                          transition={{
                            type: "spring",
                            stiffness: 400,
                            damping: 32,
                          }}
                        />
                      )}
                      <Icon
                        className={cn(
                          "size-4 shrink-0",
                          active
                            ? "text-white"
                            : "text-blue-200 group-hover:text-white",
                        )}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* User */}
      <div className="border-t border-white/15 p-4">
        {hydrated && user ? (
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/20 text-xs font-semibold text-white">
              {user.name
                .split(" ")
                .map((w) => w[0])
                .slice(0, 2)
                .join("")}
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">
                {user.name}
              </p>
              <p className="truncate text-[11px] text-blue-100">
                {user.roleLabel}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5">
            <Skeleton className="size-9 rounded-full" />
            <div className="space-y-1">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-2.5 w-16" />
            </div>
          </div>
        )}
      </div>

      {/* Kembali ke gate modul */}
      <Link
        href="/"
        onClick={onNavigate}
        className="flex h-12 items-center justify-center gap-2 border-t border-white/15 bg-gradient-to-r from-blue-950 to-indigo-800 text-center text-xs font-medium text-white transition-colors hover:from-blue-900 hover:to-indigo-700"
      >
        <LayoutGrid className="size-4" /> All Modules
      </Link>
    </div>
  );
}
