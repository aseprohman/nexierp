// types/overview-types — tipe & override lokal fitur overview modul core (dipindah verbatim dari rbac/overview.service.ts; file sumber dibersihkan pada gelombang konsolidasi).
import type { SystemOverviewStats } from "@nexierp/schemas";

/** Statistik overview + hitungan registry IAM v2.1 (routes & SET permission). */
export interface SystemOverviewStatsV2 extends SystemOverviewStats {
  /** Jumlah endpoint terdaftar core_routes (satu sumber permission code). */
  routes: number;
  /**
   * Jumlah SET permission `core_permissions` berstatus 'active' (ddl/21 —
   * core_permissions = SET bernama, bukan katalog code lagi). KEPUTUSAN:
   * angka "permissions" = count SET (bukan count route) — jumlah route
   * tersaji terpisah di field `routes`.
   */
  permissions: number;
}
