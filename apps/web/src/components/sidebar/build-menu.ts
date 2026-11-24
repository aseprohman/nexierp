/**
 * buildMenuSections — susun baris menu RBAC DATAR (`core_menus` via
 * /auth/me) menjadi sections sidebar 2 level:
 *
 *   parent NULL (grup)  → section label
 *   anak ber-urlPath    → item nav
 *
 * Aturan:
 *  - `modulePrefix` menyaring item ke modul aktif saja (exact atau prefix
 *    `/<modul>/...`) — grup yang kosong setelah penyaringan dibuang. Menu
 *    modul lain TIDAK ikut ter-render di sidebar modul aktif.
 *  - urutan stabil: `order` naik, tie-break `id` (section maupun item).
 *  - item tanpa `urlPath` (grup tanpa anak ber-url) dilewati;
 *    `externalHref`-only belum dirender (butuh href internal).
 *  - dedupe by urlPath (baris kembar antar generasi seed).
 */
import { resolveMenuIcon } from "@/components/sidebar/menu-icons";
import type { RbacMenuRow, SidebarSection } from "@/components/sidebar/types";

/** Urut menu: `order` naik, tie-break `id` (stabil). */
function byOrder(a: RbacMenuRow, b: RbacMenuRow): number {
  return (a.order ?? 0) - (b.order ?? 0) || a.id - b.id;
}

/** Item cocok prefix modul — exact atau di bawah `/<prefix>/...`. */
function inModule(urlPath: string, modulePrefix?: string): boolean {
  if (!modulePrefix) return true;
  return urlPath === modulePrefix || urlPath.startsWith(modulePrefix + "/");
}

export function buildMenuSections(
  rows: RbacMenuRow[],
  modulePrefix?: string,
): SidebarSection[] {
  // Dedupe by urlPath — baris kembar antar generasi seed menghasilkan
  // item ganda; ambil salinan pertama (urut order/id).
  const byUrl = new Map<string, RbacMenuRow>();
  for (const r of [...rows].filter((r) => !!r.urlPath).sort(byOrder)) {
    if (!byUrl.has(r.urlPath as string)) byUrl.set(r.urlPath as string, r);
  }
  const items = [...byUrl.values()];

  return rows
    .filter((r) => r.parent === null)
    .sort(byOrder)
    .map((group) => ({
      label: group.text,
      items: items
        .filter(
          (r) =>
            r.parent === group.id &&
            inModule(r.urlPath as string, modulePrefix),
        )
        .sort(byOrder)
        .map((r) => ({
          label: r.text,
          href: r.urlPath as string,
          icon: resolveMenuIcon(r.icon),
        })),
    }))
    .filter((s) => s.items.length > 0);
}
