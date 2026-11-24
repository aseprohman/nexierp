/**
 * Konfigurasi & fungsi murni fitur MENUS modul Core — pindah VERBATIM dari
 * `menus-page.tsx` (migrasi scaffold frontend): penyusunan tree menu, cakupan
 * parent per modul, dan bentuk state form. Bebas React/JSX/hook.
 */
import type { MenuItemRow } from "@/modules/core/api/menus-api";
import type { ModuleOption } from "@/modules/core/api/modules-api";

/** Node tree menu hasil penyusunan parent→children (urut `order`, lalu id). */
export interface MenuNode {
  item: MenuItemRow;
  children: MenuNode[];
}

export function buildTree(rows: MenuItemRow[]): MenuNode[] {
  const byId = new Map<number, MenuNode>();
  for (const row of rows) byId.set(row.id, { item: row, children: [] });
  const roots: MenuNode[] = [];
  for (const node of byId.values()) {
    const parent =
      node.item.parent != null ? byId.get(node.item.parent) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots; // rows sudah terurut order,id dari fetchMenus
}

/** Semua id node + turunannya (untuk hitung cascade & larang parent siklik). */
export function collectIds(node: MenuNode): number[] {
  return [node.item.id, ...node.children.flatMap(collectIds)];
}

/** Label indentasi untuk select parent — "— — Nama" per level. */
export function indentLabel(node: MenuNode, depth = 0): string {
  const prefix = "— ".repeat(depth);
  return `${prefix}${node.item.text}${node.children.length > 0 ? " (grup)" : ""}`;
}

/**
 * Cakupan parent bila modul dipilih = menu milik modul tsb BERSAMA rantai
 * leluhurnya (idiom yang sama dengan filter tree kiri — header grup lintas
 * modul tetap bisa jadi parent); `null` = tanpa batasan (modul "none").
 */
export function moduleParentScope(
  moduleId: string,
  byId: Map<number, MenuItemRow>,
): Set<number> | null {
  if (moduleId === "none") return null;
  const modId = Number(moduleId);
  const keep = new Set<number>();
  for (const row of byId.values()) {
    if (row.idCoreModules !== modId) continue;
    let cur: number | null | undefined = row.id;
    while (cur != null && !keep.has(cur)) {
      keep.add(cur);
      cur = byId.get(cur)?.parent ?? null;
    }
  }
  return keep;
}

/** Hitung jumlah node (termasuk akar) — pesan toast hapus CASCADE. */
export function countNodes(node: MenuNode): number {
  return 1 + node.children.reduce((n, c) => n + countNodes(c), 0);
}

/** Id modul dari key filter (untuk preset form create saat filter aktif). */
export function moduleIdOf(modules: ModuleOption[], key: string): number | null {
  return modules.find((m) => m.key === key)?.id ?? null;
}

/** Mode form kanan halaman menus: idle / create (preset parent+modul) / edit. */
export type FormState =
  | { mode: "idle" }
  | {
      mode: "create";
      parentPreset: number | null;
      modulePreset: number | null;
    }
  | { mode: "edit"; row: MenuItemRow };

/** Nilai mentah field form menu (string combo/state komponen) — dinormalisasi
 *  jadi `CreateMenuInput` di hook aksi `useMenusSimpanAksi`. */
export interface MenuFormValues {
  text: string;
  urlPath: string;
  parentId: string;
  order: string;
  icon: string;
  externalHref: string;
  moduleId: string;
}
