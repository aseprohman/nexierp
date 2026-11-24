/**
 * Repository DataScope — SATU-SATUNYA pengguna schema Drizzle fitur
 * data-scope (ddl/50): baca tiga tabel scope dinamis
 *   core_scope_definitions (katalog) → core_scope_assignments (pemberian
 *   whitelist ke ROLE/USER) → core_scope_values (himpunan nilai)
 * untuk evaluator `DataScopeService`, plus perakitan predicate whitelist.
 *
 * KEAMANAN: pemetaan `scope_key → kolom drizzle` hidup di KODE
 * (`SCOPE_COLUMN_MAP` di bawah) — `target_table`/`target_field` di DB hanya
 * registry UI/validasi dan TIDAK PERNAH dipakai menyusun SQL (keputusan §9.2).
 * Semantik evaluasi (precedence USER menimpa ROLE, fail-open/fail-closed)
 * tetap di service — di sini hanya query & konversi nilai.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import { DB } from "@/core/database/database-tokens";
import {
  coreModules,
  coreScopeAssignments,
  coreScopeDefinitions,
  coreScopeValues,
  coreUsersRoles,
} from "@/core/database/schema/core";
import { hrKaryawan } from "@/core/database/schema/hr";
import { invGudang } from "@/core/database/schema/inv";
import { posOutlet } from "@/core/database/schema/pos";
import type { Db, Tx } from "@/core/database/unit-of-work";

import { coerceScopeValues } from "@/core/rbac/domain/data-scope-rules";

/**
 * Alias tipe kolom/predicate drizzle untuk signature `DataScopeService`
 * (scopeFilter/warehouseScopeFilter) — service tidak boleh mengimpor
 * drizzle-orm langsung (boundary kind services/), jadi tipe di-brid lewat
 * repository. Identik dengan `AnyPgColumn` / `SQL` drizzle.
 */
export type ScopeColumn = AnyPgColumn;
/** Predicate Drizzle siap `.where()` — `undefined` = tanpa batasan. */
export type ScopePredicate = SQL;

/**
 * Pemetaan `scope_key` katalog → kolom drizzle canonical — SATU-SATUNYA
 * jalan scope ke SQL. Tipe kolom juga menentukan konversi nilai `value`
 * varchar → number (bigint) di `whitelistFilter`.
 *
 * GROWTH — menambah dimensi scope baru (mis. purchasing `suppliers`):
 *   1. Modul pemilik mendaftarkan definisi ke `core_scope_definitions`
 *      (seed/DDL modulnya — pemilik domain, bukan core);
 *   2. tambah SATU entri di sini: `"kunci-baru": tabelTarget.kolom`;
 *   3. SELESAI — evaluator `scopeValues`/`whitelistFilter` generik tanpa ubah
 *      kode (admin langsung bisa memberi whitelist via /system/datascope).
 */
export const SCOPE_COLUMN_MAP: Record<string, AnyPgColumn> = {
  // Dimensi 'outlets' milik modul POS — target fisik `pos_outlet`.`id`
  // (podman/seed-pos-core.sql §3; self-heal seed WAJIB sinkron dengan entri
  // ini — salah target = guard skip aturan / predicate salah tabel).
  outlets: posOutlet.id,
  // Dimensi 'departemen' milik modul HR — target fisik
  // `hr_karyawan`.`id_hr_departemen` (bukan PK `id` — definisi katalog
  // podman/seed-hr-core.sql §7 dikoreksi seed-hr-fix-cfg.sql; introspeksi
  // tabel untuk UI registry hidup di modules/core/repositories/iam/
  // datascope.repository.ts — salinan SCOPE_TABLE_REGISTRIES milik IAM).
  departemen: hrKaryawan.idHrDepartemen,
  // Dimensi 'storages' milik modul INV — target fisik `inv_gudang`.`id`
  // (definisi live: whitelist gudang per role inv_manager — assignment
  // core_scope_assignments id 16, nilai 15/16/17). Terdaftar sejak awal
  // agar adopsi wrapper INV tidak fail-open diam-diam (kelas bug G-23).
  storages: invGudang.id,
};

@Injectable()
export class DataScopeRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * Definisi aktif untuk `scope_key` (opsional persempit per modul) —
   * daftar id definisi; kosong = dimensi belum terdaftar (service
   * memutuskan fail-open).
   */
  async findActiveDefinitionIds(
    scopeKey: string,
    moduleId: number | undefined,
    exec: Db | Tx = this.db,
  ): Promise<number[]> {
    const defConds = [
      eq(coreScopeDefinitions.scopeKey, scopeKey),
      eq(coreScopeDefinitions.isActive, true),
      isNull(coreScopeDefinitions.deletedAt),
    ];
    if (moduleId != null) {
      defConds.push(eq(coreScopeDefinitions.idCoreModules, moduleId));
    }
    const defs = await exec
      .select({ id: coreScopeDefinitions.id })
      .from(coreScopeDefinitions)
      .where(and(...defConds));
    return defs.map((d) => d.id);
  }

  /** Id semua role milik user (union assignment role). */
  async findRoleIds(userId: number, exec: Db | Tx = this.db): Promise<number[]> {
    const roleRows = await exec
      .select({ id: coreUsersRoles.idCoreRoles })
      .from(coreUsersRoles)
      .where(eq(coreUsersRoles.idCoreUsers, userId));
    return roleRows.map((r) => r.id);
  }

  /**
   * Baris assignment aktif milik user ATAU role-nya untuk definisi
   * `defIds` — LEFT JOIN values agar assignment dengan 0 nilai tetap
   * terdeteksi (baris value NULL = deny-all, bukan fallback ke role).
   */
  async findAssignmentValueRows(
    defIds: number[],
    userId: number,
    roleIds: number[],
    exec: Db | Tx = this.db,
  ) {
    const subjectMatch = roleIds.length > 0
      ? or(
          eq(coreScopeAssignments.idCoreUsers, userId),
          and(
            sql`${coreScopeAssignments.idCoreRoles} is not null`,
            inArray(coreScopeAssignments.idCoreRoles, roleIds),
          ),
        )
      : eq(coreScopeAssignments.idCoreUsers, userId);

    return exec
      .select({
        userId: coreScopeAssignments.idCoreUsers,
        value: coreScopeValues.value,
      })
      .from(coreScopeAssignments)
      .innerJoin(
        coreScopeDefinitions,
        eq(coreScopeDefinitions.id, coreScopeAssignments.idCoreScopeDefinitions),
      )
      .leftJoin(
        coreScopeValues,
        eq(coreScopeValues.idCoreScopeAssignments, coreScopeAssignments.id),
      )
      .where(
        and(
          inArray(coreScopeAssignments.idCoreScopeDefinitions, defIds),
          eq(coreScopeAssignments.isActive, true),
          isNull(coreScopeAssignments.deletedAt),
          subjectMatch,
        ),
      );
  }

  /** Id modul terdaftar by key (`pos`, `inventory`, …) — null = belum ter-seed. */
  async findModuleIdByKey(
    moduleKey: (typeof coreModules.$inferSelect)["key"],
    exec: Db | Tx = this.db,
  ): Promise<number | null> {
    const [mod] = await exec
      .select({ id: coreModules.id })
      .from(coreModules)
      .where(eq(coreModules.key, moduleKey))
      .limit(1);
    return mod?.id ?? null;
  }

  /**
   * Perakitan predicate whitelist (sinkron — nilai sudah di-resolve
   * evaluator): `undefined` = tanpa batasan, `sql\`false\`` = whitelist
   * kosong (deny-all), else `inArray(column, nilai ter-konversi tipe)`.
   * Kolom yang dipakai predicate = kolom argumen pemanggil (objek drizzle,
   * bukan string DB); konversi tipe mengikuti `SCOPE_COLUMN_MAP[scopeKey]`.
   * Nilai yang dibuang saat konversi numerik dilaporkan via `onBuang`
   * (logging milik pemanggil — repo tidak memutuskan channel log).
   */
  whitelistFilter(
    scopeKey: string,
    column: ScopeColumn,
    values: string[],
    onBuang?: (scopeKey: string, value: string) => void,
  ): ScopePredicate | undefined {
    if (values.length === 0) return sql`false`; // dikonfigurasi tanpa nilai → kosong
    const typeCol = SCOPE_COLUMN_MAP[scopeKey] ?? column;
    const numeric = typeCol.dataType === "bigint" || typeCol.dataType === "number";
    const coerced = coerceScopeValues(scopeKey, numeric, values, onBuang);
    if (coerced.length === 0) return sql`false`;
    return inArray(column, coerced);
  }
}
