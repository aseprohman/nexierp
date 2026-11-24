/**
 * Konstanta & fungsi murni NON-UI fitur PENGGUNA — predikat keamanan baris
 * & pembangun grid izin efektif; bebas React/JSX. Pindah dari
 * `users-page.tsx` (migrasi scaffold frontend-scaffold-implementator).
 */

import { PERMISSION_ORDER } from "@nexierp/schemas";
import type { EffectiveGridRow } from "@nexierp/schemas";
import type { UserRow } from "@/modules/core/api/users-api";

/** Terkunci aktif — `locked_until` di masa depan (kolom keamanan core_users). */
export function locked(u: UserRow): boolean {
  return Boolean(u.lockedUntil && new Date(u.lockedUntil) > new Date());
}

/** Kelompokkan izin efektif per baris modul (urut MODULE_KEYS × PERMISSION_ORDER). */
export function chunkRows(list: EffectiveGridRow[]): EffectiveGridRow[][] {
  const rows: EffectiveGridRow[][] = [];
  for (let i = 0; i < list.length; i += PERMISSION_ORDER.length) {
    rows.push(list.slice(i, i + PERMISSION_ORDER.length));
  }
  return rows;
}
