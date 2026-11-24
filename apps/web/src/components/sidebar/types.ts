/**
 * Tipe library sidebar — module-agnostic, dipakai semua modul.
 * Struktur `SidebarSection`/`SidebarItem` kompatibel secara struktural
 * dengan `NavSection` (config/nav-types — nav lokal modul).
 */
import type { LucideIcon } from "lucide-react";

/** Satu item navigasi sidebar. */
export interface SidebarItem {
  label: string;
  href: string;
  icon?: LucideIcon;
  description?: string;
}

/** Satu section (grup kontekstual) — label = judul grup menu. */
export interface SidebarSection {
  label: string;
  items: SidebarItem[];
}

/**
 * Baris menu RBAC dari backend (`GET /auth/me` → `menus`, tabel
 * `core_menus`) — DATAR; tree 2 level disusun `buildMenuSections`:
 * parent NULL = section, anak = item.
 */
export interface RbacMenuRow {
  id: number;
  text: string;
  urlPath: string | null;
  order: number | null;
  parent: number | null;
  /** Nama ikon lucide (string `core_menus.icon`) — opsional. */
  icon?: string | null;
  /** Link eksternal (urlPath kosong) — belum dirender sidebar. */
  externalHref?: string | null;
}

/** Konteks modul aktif untuk header brand sidebar. */
export interface SidebarModuleContext {
  key: string;
  name: string;
  tone: string;
  icon: LucideIcon;
  href: string | null;
}
