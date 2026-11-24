/**
 * Data-scope service — EVALUATOR GENERIK tiga tabel scope dinamis (ddl/50):
 *   core_scope_definitions (katalog) → core_scope_assignments (pemberian
 *   whitelist ke ROLE/USER) → core_scope_values (himpunan nilai).
 *
 * Semantik evaluasi (docs/REKOMENDASI-datascope-dinamis.md §2/§4):
 *   - baris assignment aktif = subjek DIBATASI (whitelist) ke himpunan nilai
 *     `core_scope_values`-nya;
 *   - TIDAK ada baris apa pun untuk definisi tsb = tanpa batasan (fail-open
 *     `null` — paritas perilaku lama);
 *   - baris milik USER (jika ada) MENGGANTIKAN union baris semua ROLE user;
 *   - assignment dengan 0 nilai = terdaftar tapi tidak melihat apa pun
 *     (fail-closed `[]` — paritas `[]` evaluator lama).
 *
 * KEBIJAKAN DEFAULT FAIL-OPEN (keputusan iterasi inventory, dipakai modul
 * manapun): tanpa konfigurasi scope = tidak dibatasi (`null`); bila ada
 * assignment, himpunan nilai jadi allow-list (fail-closed di luar whitelist).
 *
 * KEAMANAN: pemetaan `scope_key → kolom drizzle` hidup di KODE
 * (`SCOPE_COLUMN_MAP` di repositories/data-scope.repository.ts) —
 * `target_table`/`target_field` di DB hanya registry UI/validasi dan TIDAK
 * PERNAH dipakai menyusun SQL (keputusan §9.2).
 *
 * Tabel legacy `core_data_scopes` DIBEKUKAN (ddl/50): tidak lagi dibaca
 * evaluator; barisnya sudah dimigrasi ke tiga tabel baru (patch ddl/50 §5).
 * Wrapper lama (`scopeWarehouseIds`/`warehouseScopeFilter`/`scopeIds`)
 * dipertahankan sebagai delegasi demi 6 pemakai inventory tanpa perubahan.
 */
import { Inject, Injectable, Logger } from "@nestjs/common";

import { DB } from "@/core/database/database-tokens";
import type { Db, Tx } from "@/core/database/unit-of-work";
import { dataScopeDecision } from "@/core/rbac/domain/data-scope-rules";
import {
  DataScopeRepository,
  type ScopeColumn,
  type ScopePredicate,
} from "@/core/rbac/repositories/data-scope.repository";
import type {
  DataScopeDecision,
  ScopeActor,
} from "@/core/rbac/types/rbac-types";

/** Tipe scope legacy (kompat api lama) — kini dipetakan ke katalog ddl/50. */
export type ScopeType = "company" | "warehouse" | "outlet" | "property" | "channel";

/**
 * Executor yang boleh dilewatkan (null/undefined → koneksi db service).
 * Menyentuh tipe `Db | Tx` (unit-of-work) — hidup di lapisan service, bukan
 * types/ (boundary kinds murni tanpa core/database). Dierkspor barrel demi
 * permukaan simbol `@/core/rbac` tetap.
 */
export type ScopeExecutor = Db | Tx | null | undefined;

@Injectable()
export class DataScopeService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly dataScopeRepo: DataScopeRepository,
  ) {}

  /**
   * EVALUATOR GENERIK — himpunan nilai whitelist user untuk satu dimensi
   * scope (`scope_key` katalog), atau `null` = tanpa batasan (fail-open —
   * LIHAT doc header). Himpunan kosong (`[]`) = dikonfigurasi tanpa nilai
   * → tidak melihat apa pun. Precedence: assignment USER ada → menimpa
   * union assignment ROLE user tsb.
   *
   * `moduleId` opsional — persempit katalog ke satu modul bila `scope_key`
   * sama dipakai lebih dari satu modul (definisi aktif tanpa soft-delete).
   * `executor` opsional — jalankan evaluasi pada koneksi/tx tertentu
   * (default koneksi db service; konfigurasi scope data lambat-berubah,
   * tx pemanggil tidak wajib membaca konsisten snapshot sendiri).
   */
  async scopeValues(
    userId: number,
    scopeKey: string,
    moduleId?: number,
    executor: Db | Tx = this.db,
  ): Promise<string[] | null> {
    // 1) Definisi aktif untuk scope_key (opsional per modul).
    const defIds = await this.dataScopeRepo.findActiveDefinitionIds(
      scopeKey,
      moduleId,
      executor,
    );
    // Fail-open: dimensi belum terdaftar di katalog → tanpa batasan.
    if (defIds.length === 0) return null;

    // 2) Assignment aktif milik user ATAU role-nya — LEFT JOIN values agar
    //    assignment dengan 0 nilai tetap terdeteksi (baris value NULL =
    //    deny-all, bukan fallback ke role).
    const roleIds = await this.dataScopeRepo.findRoleIds(userId, executor);
    const rows = await this.dataScopeRepo.findAssignmentValueRows(
      defIds,
      userId,
      roleIds,
      executor,
    );

    // 3) Precedence: user rows ada → union milik user (override role);
    //    hanya role rows → union role; tidak ada apa pun → null (fail-open).
    if (rows.length === 0) return null;
    const userRows = rows.filter((r) => r.userId === userId);
    const picked = userRows.length > 0 ? userRows : rows;
    const values = new Set<string>();
    for (const row of picked) {
      if (row.value != null) values.add(row.value);
    }
    return [...values];
  }

  /**
   * Predicate Drizzle siap `.where()` — pola `warehouseScopeFilter` eksisting:
   * `undefined` = tanpa batasan (fail-open), `sql\`false\`` = whitelist kosong
   * (deny-all), else `inArray(column, nilai ter-konversi tipe)`. Kolom yang
   * dipakai predicate = kolom argumen pemanggil (objek drizzle, bukan string
   * DB); konversi tipe mengikuti pemetaan `SCOPE_COLUMN_MAP[scopeKey]`.
   */
  async scopeFilter(
    userId: number,
    scopeKey: string,
    column: ScopeColumn,
  ): Promise<ScopePredicate | undefined> {
    const values = await this.scopeValues(userId, scopeKey);
    if (values == null) return undefined;
    return this.dataScopeRepo.whitelistFilter(scopeKey, column, values, (k, v) =>
      logger.warn(
        `scope '${k}': nilai non-numerik "${v.slice(0, 12)}…" dibuang (kolom target bigint — periksa flavor nilai yang disimpan)`,
      ),
    );
  }

  /**
   * DECISION berdimensi OUTLET (POS) untuk satu aktor — pola pemakaian
   * pertama data-scope (G-23; pola untuk INV `storages`/SALES menyusul,
   * lihat core/rbac/types/rbac-types.ts). Mengembalikan keputusan tiga-mode
   * dari dimensi katalog `outlets` milik modul 'pos' (target `pos_outlet`.`id`
   * — SCOPE_COLUMN_MAP):
   *   - SEMUA    → dimensi tak terdaftar / modul 'pos' tak terdaftar /
   *                tanpa assignment hidup / aktor tidak diketahui (fail-open
   *                — paritas deployment existing);
   *   - DENY_ALL → assignment hidup tanpa nilai (atau nilai semua non-numerik);
   *   - DAFTAR   → whitelist `ids` (union ROLE; baris USER menimpa — evaluator).
   *
   * `executor` opsional — evaluasi berjalan di koneksi/tx tsb (default db
   * service). Aman dipanggil di dalam `uow.withTransaction`.
   */
  async filterOutletIds(
    executor?: ScopeExecutor,
    actor?: ScopeActor | null,
  ): Promise<DataScopeDecision> {
    // Aktor tidak diketahui → evaluasi per-user tak berlaku → fail-open
    // (endpoint-nya sendiri sudah wajib auth via JwtAuthGuard).
    if (actor?.id == null) return { mode: "SEMUA" };
    const moduleId = await this.dataScopeRepo.findModuleIdByKey(
      "pos",
      executor ?? this.db,
    );
    // Modul 'pos' belum ter-seed → dimensinya pun belum terdaftar → SEMUA.
    if (moduleId == null) return { mode: "SEMUA" };
    const values = await this.scopeValues(actor.id, "outlets", moduleId, executor ?? this.db);
    return dataScopeDecision(values);
  }

  /**
   * DECISION berdimensi GUDANG (INV) untuk satu aktor — pola `filterOutletIds`
   * (pemakai pertama dimensi INV: dokumen mutasi barang — inv_mutasi_dokumen
   * sumber/tujuan → inv_lokasi_stok.id_inv_gudang). Mengembalikan keputusan
   * tiga-mode dari dimensi katalog `storages` milik modul 'inventory'
   * (target `inv_gudang`.`id` — SCOPE_COLUMN_MAP):
   *   - SEMUA    → dimensi tak terdaftar / tanpa assignment hidup / aktor
   *                tidak diketahui (fail-open — paritas deployment existing);
   *   - DENY_ALL → assignment hidup tanpa nilai;
   *   - DAFTAR   → whitelist id gudang (union ROLE; baris USER menimpa).
   *
   * `executor` opsional — evaluasi berjalan di koneksi/tx tsb (default db
   * service). Aman dipanggil di dalam `uow.withTransaction`.
   */
  async filterStoragesIds(
    executor?: ScopeExecutor,
    actor?: ScopeActor | null,
  ): Promise<DataScopeDecision> {
    // Aktor tidak diketahui → evaluasi per-user tak berlaku → fail-open
    // (endpoint-nya sendiri sudah wajib auth via JwtAuthGuard).
    if (actor?.id == null) return { mode: "SEMUA" };
    const moduleId = await this.dataScopeRepo.findModuleIdByKey(
      "inventory",
      executor ?? this.db,
    );
    // Modul 'inventory' belum ter-seed → dimensinya pun belum terdaftar → SEMUA.
    if (moduleId == null) return { mode: "SEMUA" };
    const values = await this.scopeValues(actor.id, "storages", moduleId, executor ?? this.db);
    return dataScopeDecision(values);
  }

  /* -------------------------------------------------------------- */
  /* Wrapper kompatibilitas — pemakai (service modul domain) menyusul  */
  /* bersih modulnya yang dimigrasi.                                   */
  /* -------------------------------------------------------------- */

  /**
   * Himpunan id gudang/node storages milik user (katalog `storages`), atau
   * `null` = tanpa batasan (fail-open); `[]` = tidak melihat apa pun.
   * Konversi numerik langsung — kolom pemetaan `storages` mengikuti modul
   * pemiliknya (inventory tidak dimigrasi ke repo ini).
   */
  async scopeWarehouseIds(userId: number): Promise<number[] | null> {
    const values = await this.scopeValues(userId, "storages");
    if (values == null) return null;
    return values.map(Number).filter((n) => Number.isFinite(n));
  }

  /**
   * Predicate berdimensi gudang/node storages — delegasi ke
   * `scopeFilter(userId, "storages", column)`. Pemakaian:
   *
   *   const scope = await this.dataScope.warehouseScopeFilter(user.id, mv.idInventoryWarehouses);
   *   let q = db.select().from(mv);
   *   if (scope) q = q.where(scope); // undefined → tanpa filter
   */
  async warehouseScopeFilter(
    userId: number,
    column: ScopeColumn,
  ): Promise<ScopePredicate | undefined> {
    return this.scopeFilter(userId, "storages", column);
  }

  /**
   * Wrapper legacy per scope_type — kini delegasi ke katalog ddl/50:
   * `warehouse` → scope_key `storages`. Tipe lain (company/outlet/property/
   * channel) belum punya definisi katalog → fail-open `null` (perilaku sama
   * dengan legacy tanpa baris scope).
   */
  async scopeIds(userId: number, scopeType: ScopeType): Promise<number[] | null> {
    if (scopeType !== "warehouse") return null;
    return this.scopeWarehouseIds(userId);
  }
}

/** Logger modul-level — dipakai peringatan nilai scope terbuang (coerce). */
const logger = new Logger(DataScopeService.name);
