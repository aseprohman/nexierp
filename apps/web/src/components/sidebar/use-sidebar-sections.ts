"use client";

/**
 * useSidebarSections — resolver SUMBER sections sidebar untuk modul aktif
 * (dipakai library sidebar di semua modul):
 *
 * 1. DATA-DRIVEN (utama): menu RBAC backend dari `/auth/me` (auth store)
 *    difilter ke prefix modul aktif via `buildMenuSections` — menu ter-filter
 *    per role di server, pengelompokan kontekstual dari `core_menus`.
 * 2. FALLBACK nav lokal (`src/modules/<modul>/nav.ts` via
 *    `getModuleSections`) — dipakai bila sesi belum ready, user belum punya
 *    menu backend untuk modul aktif, atau modul belum di-seed menunya.
 *
 * Mengembalikan juga `activeHref` (match TERPANJANG untuk menu RBAC —
 * `/core/users` tidak boleh menandai item Overview (/core) hanya karena
 * prefix) dan konteks modul aktif untuk header brand.
 */
import { usePathname } from "next/navigation";
import { useMemo } from "react";
import { buildMenuSections } from "@/components/sidebar/build-menu";
import type {
  SidebarModuleContext,
  SidebarSection,
} from "@/components/sidebar/types";
import { getModuleSections, resolveModuleByPath } from "@/config/modules";
import { useAuthStore } from "@/stores/auth-store";

export interface SidebarSectionsResult {
  /** Konteks modul aktif (null = di luar modul mana pun). */
  activeModule: SidebarModuleContext | null;
  /** Sections terpilih (menu RBAC atau fallback nav lokal). */
  sections: SidebarSection[];
  /** true bila sections datang dari menu RBAC backend. */
  dataDriven: boolean;
  /** href item aktif (match terpanjang) — null pada fallback lokal. */
  activeHref: string | null;
}

export function useSidebarSections(): SidebarSectionsResult {
  const pathname = usePathname();
  const menus = useAuthStore((s) => s.menus);
  const authReady = useAuthStore((s) => s.ready);

  return useMemo(() => {
    const modul = resolveModuleByPath(pathname);
    const activeModule: SidebarModuleContext | null = modul
      ? {
          key: modul.key,
          name: modul.name,
          tone: modul.tone,
          icon: modul.icon,
          href: modul.href,
        }
      : null;

    // 1. Data-driven — menu RBAC backend difilter prefix modul aktif.
    const backendSections =
      authReady && menus.length > 0 && modul?.href
        ? buildMenuSections(menus, modul.href)
        : [];
    const dataDriven = backendSections.length > 0;

    // 2. Fallback nav lokal modul.
    const fallbackSections: SidebarSection[] = modul
      ? getModuleSections(modul.key).map((section) => ({
          label: section.label,
          items: section.items.map((item) => ({
            label: item.label,
            href: item.href,
            icon: item.icon,
            description: item.description,
          })),
        }))
      : [];

    const sections = dataDriven ? backendSections : fallbackSections;

    const activeHref = dataDriven
      ? sections
          .flatMap((s) => s.items.map((i) => i.href))
          .filter((p) => pathname === p || pathname.startsWith(p + "/"))
          .reduce((best, p) => (p.length > best.length ? p : best), "")
      : null;

    return { activeModule, sections, dataDriven, activeHref };
  }, [pathname, menus, authReady]);
}
