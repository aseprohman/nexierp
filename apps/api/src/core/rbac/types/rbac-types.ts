/**
 * Tipe RBAC murni — tanpa import Nest/Drizzle/DB (boundary kind types/).
 *
 * Identitas aktor yang dipasang `JwtAuthGuard` di `req.user` — satu-satunya
 * sumber aktor untuk guard RBAC, audit, dsb. (BUKAN payload client).
 */
export interface AuthenticatedUser {
  /** PK core_users (JWT claim `sub`). */
  id: number;
  /** Natural key core_users (JWT claim `username`). */
  username: string;
  /** PK core_sessions (JWT claim `sid`) — untuk revoke/logout. */
  sessionId: number;
}

/**
 * DATA-SCOPE DECISION types — jembatan evaluator `DataScopeService` →
 * keputusan tiga-mode yang siap dipakai query modul domain.
 *
 * POLA PEMAKAIAN (modul POS pemakai PERTAMA — G-23):
 *
 *   const scope = await this.dataScope.filterOutletIds(executor, ctx.actor);
 *   if (scope.mode === "DENY_ALL") return halamanKosong;           // 0 baris
 *   // DAFTAR → tambahkan `inArray(tabel.idOutlet, scope.ids!)` di where;
 *   // SEMUA → tanpa predicate (fail-open — paritas perilaku lama).
 *
 * Semantik (podman/seed-pos-core.sql §3 + evaluator data-scope.service):
 *   - dimensi tidak terdaftar / TANPA assignment hidup → SEMUA (fail-open);
 *   - assignment hidup TANPA nilai → DENY_ALL (fail-closed);
 *   - assignment dengan nilai → DAFTAR (union nilai); baris milik USER
 *     MENGGANTIKAN union baris ROLE-nya (evaluator yang memutuskan).
 *
 * Dimensi terdaftar saat ini (SCOPE_COLUMN_MAP di repositories/
 * data-scope.repository.ts — peta `scope_key → kolom drizzle` EKSPILIT di
 * kode, bukan dari DB):
 *   - `outlets`  → `pos_outlet`.`id`   (milik modul 'pos' — seed-pos-core.sql §3);
 *   - `storages` → `inv_gudang`.`id`   (milik modul 'inventory' — pemakai
 *     pertama: dokumen mutasi barang, wrapper `filterStoragesIds`).
 * Modul lain menyusul pola ini: panggil `filterOutletIds` (POS) /
 * `filterStoragesIds` (INV) atau tambahkan wrapper serupa di data-scope
 * service + satu entri `SCOPE_COLUMN_MAP` milik modulnya masing-masing.
 */

/** Tiga mode keputusan scope — Analog `null | [] | [nilai…]` evaluator. */
export type DataScopeMode = "SEMUA" | "DAFTAR" | "DENY_ALL";

/** Keputusan scope untuk satu aktor pada satu dimensi. */
export interface DataScopeDecision {
  mode: DataScopeMode;
  /** Whitelist id target — hanya terisi bila mode DAFTAR (non-kosong). */
  ids?: number[];
}

/** Alias berdimensi outlet POS (`outlets` → pos_outlet.id). */
export type OutletScope = DataScopeDecision;

/** Aktor minimum untuk evaluasi scope — cukup PK core_users. */
export type ScopeActor = { id: number };
