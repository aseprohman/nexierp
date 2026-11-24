import { Bot, Package, ShieldCheck, type LucideIcon } from "lucide-react";
import type { NavSection } from "@/config/nav-types";
import { navSections as aiNav } from "@/modules/ai/nav";
import { navSections as systemNav } from "@/modules/core/nav";
import { navSections as invNav } from "@/modules/inv/nav";

/**
 * Kunci modul = `core_modules.key` di DB (sumber registry backend
 * GET /system/modules). Modul "system" (repo lama) sekarang ber-folder
 * `src/modules/core` & ber-route `/core/*` — KUNCI DB-nya tetap "system"
 * (kontrak: enum DB, permission code "system.*", audit moduleKey), jadi
 * jangan rename nilai kunci ini sampai DB-nya ikut berubah.
 *
 * Modul INVENTORY (FE) hidup di `src/modules/inv` & ber-route `/inventory/*`;
 * kontrak schema satu sumber `@nexierp/schemas` (src/inv).
 */
export type ModuleKey =
  | "system"
  | "inventory"
  | "ai"

export interface ErpModule {
  key: ModuleKey;
  name: string;
  tagline: string;
  href: string | null;
  icon: LucideIcon;
  /** kelas gradient tile pada kartu overview */
  tone: string;
  status: "available" | "soon";
  /** Mirror `core_modules.is_core` — modul infrastruktur inti (bukan modul bisnis) disembunyikan dari panel showcase login. */
  isCore?: boolean;
  /** Modul tidak di-showcase di panel login (diakses mandiri setelah login). */
  hideFromLogin?: boolean;
  /** Fitur unggulan — tampil pada kartu overview. */
  features: string;
}

export const ERP_MODULES: ErpModule[] = [
  {
    key: "system",
    name: "System & Authorization",
    tagline:
      "Pengguna, role & izin, data scope, approval limit, SoD, audit trail & security",
    href: "/core",
    icon: ShieldCheck,
    tone: "from-fuchsia-500 to-pink-600",
    status: "available",
    isCore: true,
    features:
      "Pengguna & Role, Matriks Izin, Data Scope, Approval Limit, SoD, Audit Trail, Media, Konfigurasi Environment",
  },
  {
    key: "inventory",
    name: "Inventory",
    tagline:
      "Katalog produk, gudang & lokasi, gerakan stok, penyesuaian, landed cost, ATP & laporan",
    href: "/inventory",
    icon: Package,
    tone: "from-blue-500 to-cyan-600",
    status: "available",
    features:
      "Produk & Varian, Gudang, Lot/Serial FEFO, Mutasi Barang, Penyesuaian, Landed Cost, Kartu Stok, Reorder",
  },
  {
    key: "ai",
    name: "AI LLM",
    tagline:
      "LLM multi-vendor: provider & model, harga historis, budget bulanan (uang), persona & pengetahuan chatbot, ledger biaya pemakaian dengan ambang alert",
    // Konvensi href = ROOT modul (resolveModuleByPath) — halaman pertama modul
    // adalah /ai/pemakaian (dashboard biaya).
    href: "/ai",
    icon: Bot,
    tone: "from-cyan-500 to-blue-600",
    status: "available",
    features:
      "Dashboard Biaya (ledger & rekap budget), Uji Panggilan LLM, Provider & Uji Koneksi, Model & Harga Historis, Persona Chatbot, Pengetahuan & Impor Dokumen",
  },
];

/**
 * Ringkasan fitur untuk kartu overview — `max` fitur pertama dipisah koma.
 * Koma di dalam tanda kurung (mis. "(VA, E-Wallet, QRIS)") tidak dipecah.
 */
export function topFeatures(features: string, max = 3): string {
  const parts: string[] = [];
  for (const piece of features.split(",")) {
    const last = parts[parts.length - 1];
    if (last && last.split("(").length !== last.split(")").length) {
      parts[parts.length - 1] = `${last}, ${piece.trim()}`;
      continue;
    }
    parts.push(piece.trim());
  }
  return parts.slice(0, max).join(", ");
}

export function resolveModuleByPath(pathname: string): ErpModule | null {
  return (
    ERP_MODULES.find(
      (m) =>
        m.href && (pathname === m.href || pathname.startsWith(m.href + "/")),
    ) ?? null
  );
}

/**
 * URL landing sebuah modul = item navigasi pertama pada section "Utama".
 * Modul Core ber-landing di `/core` (bukan `/core/dashboard`), modul lain
 * ber-landing di `/x/dashboard`. Selalu pakai helper ini — jangan hardcode
 * `${module.href}/dashboard`.
 */
export function getModuleHomeHref(key: ModuleKey): string {
  return (
    getModuleSections(key)[0]?.items[0]?.href ??
    ERP_MODULES.find((m) => m.key === key)?.href ??
    "/"
  );
}

const NAV_BY_KEY: Partial<Record<ModuleKey, NavSection[]>> = {
  system: systemNav,
  inventory: invNav,
  ai: aiNav,
};

export function getModuleSections(key: ModuleKey): NavSection[] {
  return NAV_BY_KEY[key] ?? [];
}

export interface ModuleNavItem {
  module: ErpModule;
  item: NavSection["items"][number];
}

export function allModuleNavItems(): ModuleNavItem[] {
  return ERP_MODULES.flatMap((module) =>
    (NAV_BY_KEY[module.key] ?? []).flatMap((section) =>
      section.items.map((item) => ({ module, item })),
    ),
  );
}

/**
 * Cari item navigasi untuk sebuah pathname — memilih match TERPANJANG
 * agar `/core/users` jatuh ke item "Users", bukan
 * ke item "Overview" (/core) yang hanya kebetulan jadi prefix-nya.
 */
export function findModuleNavItem(pathname: string): ModuleNavItem | undefined {
  const matches = allModuleNavItems().filter(
    (x) => pathname === x.item.href || pathname.startsWith(x.item.href + "/"),
  );
  if (matches.length === 0) return undefined;
  return matches.reduce((best, x) =>
    x.item.href.length > best.item.href.length ? x : best,
  );
}
