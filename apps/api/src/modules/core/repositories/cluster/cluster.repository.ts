/**
 * ClusterRepository — SATU-SATUNYA pengguna schema Drizzle fitur CLUSTER
 * modul CORE (konfigurasi Cluster Modul CORE, ddl/55-core-cluster): master
 * `core_cluster` (list/paging, cari hidup, insert, patch ber-version, soft
 * delete), junction `core_cluster_modules` (N:M cluster ↔ modul registry)
 * dan `core_cluster_features` (detail cluster-modul ↔ fitur) — REPLACE set
 * hidup dengan semantik revive/insert/soft-delete (pola pos outlet metode
 * bayar) + katalog global `core_modules` / `core_modules_features` (validasi
 * id sync & opsi UI assign).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (mutasi: repo + audit dalam SATU tx) atau
 * `this.db` untuk baca non-transaksi. Query & mapping BARIS → VIEW pindah
 * VERBATIM dari core-cluster.service.ts (kontrak VIEW = `@nexierp/schemas`
 * core/cluster); nilai INSERT/UPDATE (kolom bisnis — version +1, status,
 * dsb.) dibangun service. Guard bisnis (404/409/400) tetap di service.
 */
import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import {
  coreCluster,
  coreClusterFeatures,
  coreClusterModules,
  coreModules,
  coreModulesFeatures,
} from "@/core/database/schema/core";
import {
  buildPage,
  drizzlePageBounds,
  type Page,
  type ParsedPageRequest,
  type PageSort,
  type SortDir,
} from "@/core/common";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type {
  CoreClusterListQuery,
  CoreClusterModulOption,
  CoreClusterModulView,
  CoreClusterView,
} from "@nexierp/schemas";

/** Alias baris drizzle — mapper view. */
export type ClusterRow = typeof coreCluster.$inferSelect;
type ClusterModulRow = typeof coreClusterModules.$inferSelect;

/** Whitelist kolom sort list cluster — snake_case konvensi FE + camelCase. */
const CLUSTER_SORT_COLUMNS = {
  code: coreCluster.code,
  nama: coreCluster.nama,
  urutan: coreCluster.urutan,
  status: coreCluster.status,
  created_at: coreCluster.createdAt,
  createdAt: coreCluster.createdAt,
  updated_at: coreCluster.updatedAt,
  updatedAt: coreCluster.updatedAt,
};

/** `field` (ASC) | `-field` (DESC) → bentuk `PageSort` (konvensi §6). */
function parseSortSpec(sort?: string): PageSort | undefined {
  if (!sort) return undefined;
  const dir: SortDir = sort.startsWith("-") ? "desc" : "asc";
  return { field: sort.replace(/^[+-]/, ""), dir };
}

/** Mapper baris core_cluster → view `coreClusterViewSchema` (waktu ISO-8601). */
export function clusterToView(row: ClusterRow, jumlahModul: number): CoreClusterView {
  return {
    id: row.id,
    entityId: row.entityId,
    code: row.code,
    nama: row.nama,
    deskripsi: row.deskripsi,
    icon: row.icon,
    tone: row.tone,
    urutan: row.urutan,
    status: row.status,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    jumlahModul,
  };
}

/** Ringkasan cluster utk audit before/after (snake_case pola tenants). */
export function snapshotCluster(row: ClusterRow) {
  return {
    code: row.code,
    nama: row.nama,
    deskripsi: row.deskripsi,
    icon: row.icon,
    tone: row.tone,
    urutan: row.urutan,
    status: row.status,
    version: row.version,
  };
}

@Injectable()
export class ClusterRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* -------------------------------------------------------------- */
  /* CRUD master cluster                                             */
  /* -------------------------------------------------------------- */

  /**
   * Daftar cluster paging (?page&limit&sort&search&status) — soft-delete
   * aware; `jumlahModul` = count assignment hidup per cluster (subquery
   * terkorelasi `core_cluster_modules` deleted_at NULL). Sort whitelist
   * kolom (field tak dikenal → 400 VAL-400 di layer parse); default urut
   * `urutan`, `id`.
   */
  async list(query: CoreClusterListQuery): Promise<Page<CoreClusterView>> {
    const req: ParsedPageRequest = {
      page: query.page,
      limit: query.limit,
      offset: (query.page - 1) * query.limit,
      sort: parseSortSpec(query.sort),
      filters: {},
    };

    const conds: SQL[] = [isNull(coreCluster.deletedAt)];
    const term = query.search?.trim();
    if (term) {
      const q = `%${term}%`;
      const like = or(ilike(coreCluster.code, q), ilike(coreCluster.nama, q));
      if (like) conds.push(like);
    }
    if (query.status) conds.push(eq(coreCluster.status, query.status));
    const where = and(...conds);

    const bounds = drizzlePageBounds(req, CLUSTER_SORT_COLUMNS);
    const rows = await this.db
      .select({
        cluster: coreCluster,
        jumlahModul: sql<number>`(select count(*)::int from ${coreClusterModules} ccm
          where ccm.id_core_cluster = ${coreCluster.id} and ccm.deleted_at is null)`,
      })
      .from(coreCluster)
      .where(where)
      .orderBy(
        ...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(coreCluster.urutan), asc(coreCluster.id)]),
      )
      .limit(bounds.limit)
      .offset(bounds.offset);

    const [totals] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(coreCluster)
      .where(where);

    return buildPage<CoreClusterView>(
      rows.map((r) => clusterToView(r.cluster, r.jumlahModul)),
      totals?.total ?? 0,
      req,
    );
  }

  /**
   * Katalog modul registry (SEMUA `core_modules`, urut `key`) + fitur aktif
   * (`core_modules_features` is_active=true — tabel tanpa deleted_at) per
   * modul — opsi UI assign cluster (GET /system/cluster/modul-options).
   */
  async modulOptions(): Promise<CoreClusterModulOption[]> {
    const modulRows = await this.db
      .select({
        id: coreModules.id,
        key: coreModules.key,
        name: coreModules.name,
        tagline: coreModules.tagline,
        enabled: coreModules.enabled,
      })
      .from(coreModules)
      .orderBy(asc(coreModules.key));

    const fiturRows = await this.db
      .select({
        idCoreModules: coreModulesFeatures.idCoreModules,
        id: coreModulesFeatures.id,
        featuresFolder: coreModulesFeatures.featuresFolder,
        description: coreModulesFeatures.description,
      })
      .from(coreModulesFeatures)
      .where(eq(coreModulesFeatures.isActive, true))
      .orderBy(asc(coreModulesFeatures.id));

    const fiturByModul = new Map<number, CoreClusterModulOption["fitur"]>();
    for (const f of fiturRows) {
      const list = fiturByModul.get(f.idCoreModules) ?? [];
      list.push({ id: f.id, featuresFolder: f.featuresFolder, description: f.description });
      fiturByModul.set(f.idCoreModules, list);
    }

    return modulRows.map((m) => ({
      id: m.id,
      key: m.key,
      name: m.name,
      tagline: m.tagline,
      enabled: m.enabled,
      fitur: fiturByModul.get(m.id) ?? [],
    }));
  }

  /** Baris cluster hidup by id — `undefined` bila tidak ada / terhapus. */
  async cariHidup(exec: Db | Tx, id: number): Promise<ClusterRow | undefined> {
    const [row] = await exec
      .select()
      .from(coreCluster)
      .where(and(eq(coreCluster.id, id), isNull(coreCluster.deletedAt)))
      .limit(1);
    return row;
  }

  /** Baris cluster-modul hidup by id — `undefined` bila tidak ada (parent sync fitur). */
  async cariModulHidup(exec: Db | Tx, id: number): Promise<ClusterModulRow | undefined> {
    const [row] = await exec
      .select()
      .from(coreClusterModules)
      .where(and(eq(coreClusterModules.id, id), isNull(coreClusterModules.deletedAt)))
      .limit(1);
    return row;
  }

  /** Id cluster hidup lain berkode sama — pre-check dup code (409 di service). */
  async cariHidupByKode(exec: Db | Tx, code: string): Promise<{ id: number } | undefined> {
    const [dup] = await exec
      .select({ id: coreCluster.id })
      .from(coreCluster)
      .where(and(eq(coreCluster.code, code), isNull(coreCluster.deletedAt)))
      .limit(1);
    return dup;
  }

  /** Count assignment modul hidup satu cluster. */
  async jumlahModul(exec: Db | Tx, id: number): Promise<number> {
    const [row] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(coreClusterModules)
      .where(
        and(eq(coreClusterModules.idCoreCluster, id), isNull(coreClusterModules.deletedAt)),
      );
    return row?.total ?? 0;
  }

  /** Id modul registry yang dikenal dari `ids` — validasi syncModul (400 di service). */
  async idModulDikenal(tx: Tx, ids: number[]): Promise<number[]> {
    if (ids.length === 0) return [];
    const rows = await tx
      .select({ id: coreModules.id })
      .from(coreModules)
      .where(inArray(coreModules.id, ids));
    return rows.map((r) => r.id);
  }

  /** Baris katalog fitur by id (`idCoreModules` miliknya) — validasi syncFitur. */
  async barisFiturByIds(
    tx: Tx,
    ids: number[],
  ): Promise<{ id: number; idCoreModules: number }[]> {
    if (ids.length === 0) return [];
    return tx
      .select({
        id: coreModulesFeatures.id,
        idCoreModules: coreModulesFeatures.idCoreModules,
      })
      .from(coreModulesFeatures)
      .where(inArray(coreModulesFeatures.id, ids));
  }

  /** Insert cluster baru — nilai kolom dibangun service; returning baris penuh. */
  async insert(tx: Tx, values: Omit<typeof coreCluster.$inferInsert, "id">): Promise<ClusterRow> {
    const [row] = await tx.insert(coreCluster).values(values).returning();
    return row;
  }

  /**
   * Patch ber-version (optimistic lock) — set kolom dibangun service;
   * `where` id + version terkini + hidup. `undefined` = version berubah di
   * antara baca & tulis (race — 409 di service).
   */
  async updateBerVersion(
    tx: Tx,
    id: number,
    version: number,
    set: Partial<Omit<typeof coreCluster.$inferInsert, "id">> &
      Pick<typeof coreCluster.$inferInsert, "version" | "updatedAt">,
  ): Promise<ClusterRow | undefined> {
    const [updated] = await tx
      .update(coreCluster)
      .set(set)
      .where(
        and(eq(coreCluster.id, id), eq(coreCluster.version, version), isNull(coreCluster.deletedAt)),
      )
      .returning();
    return updated;
  }

  /** Soft delete cluster (set deleted_at — JANGAN hard delete). */
  async softDelete(tx: Tx, id: number): Promise<void> {
    await tx
      .update(coreCluster)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(coreCluster.id, id), isNull(coreCluster.deletedAt)));
  }

  /* -------------------------------------------------------------- */
  /* Sinkronisasi assignment modul & fitur (junction)                */
  /* -------------------------------------------------------------- */

  /**
   * REPLACE set assignment modul hidup cluster (semantik revive/insert) —
   * pasangan hilang dari set → soft delete; pasangan baru → REVIVE baris
   * soft-deleted (deleted_at=NULL) dulu bila ada, selain itu INSERT (pair
   * partial-unique hidup). Return id modul hidup SEBELUM & SESUDAH (payload
   * audit sync_modul di service).
   */
  async syncModulJunction(
    tx: Tx,
    idCluster: number,
    targetIds: number[],
  ): Promise<{ sebelum: number[]; sesudah: number[] }> {
    const existing = await tx
      .select({
        id: coreClusterModules.id,
        idCoreModules: coreClusterModules.idCoreModules,
        deletedAt: coreClusterModules.deletedAt,
      })
      .from(coreClusterModules)
      .where(eq(coreClusterModules.idCoreCluster, idCluster));
    const hidup = new Set(existing.filter((r) => r.deletedAt == null).map((r) => r.idCoreModules));
    const mati = new Set(existing.filter((r) => r.deletedAt != null).map((r) => r.idCoreModules));
    const diminta = new Set(targetIds);

    // 1) Revive pasangan soft-deleted yang masuk lagi dalam set.
    const revive = targetIds.filter((x) => mati.has(x));
    if (revive.length > 0) {
      await tx
        .update(coreClusterModules)
        .set({ deletedAt: null, updatedAt: new Date() })
        .where(
          and(
            eq(coreClusterModules.idCoreCluster, idCluster),
            inArray(coreClusterModules.idCoreModules, revive),
          ),
        );
    }
    // 2) Insert pasangan yang belum pernah ada.
    const baru = targetIds.filter((x) => !hidup.has(x) && !mati.has(x));
    if (baru.length > 0) {
      await tx
        .insert(coreClusterModules)
        .values(baru.map((idCoreModules) => ({ idCoreCluster: idCluster, idCoreModules })))
        .onConflictDoNothing();
    }
    // 3) Soft delete pasangan hidup yang hilang dari set.
    const hilang = [...hidup].filter((x) => !diminta.has(x));
    if (hilang.length > 0) {
      await tx
        .update(coreClusterModules)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(coreClusterModules.idCoreCluster, idCluster),
            inArray(coreClusterModules.idCoreModules, hilang),
          ),
        );
    }

    return {
      sebelum: [...hidup].sort((a, b) => a - b),
      sesudah: await this.idsModulAktif(tx, idCluster),
    };
  }

  /**
   * REPLACE set fitur hidup SATU baris cluster-modul — semantik
   * syncModulJunction di level `core_cluster_features`. Return id fitur
   * hidup SEBELUM & SESUDAH (payload audit sync_fitur di service).
   */
  async syncFiturJunction(
    tx: Tx,
    idModulCluster: number,
    targetIds: number[],
  ): Promise<{ sebelum: number[]; sesudah: number[] }> {
    const existing = await tx
      .select({
        id: coreClusterFeatures.id,
        idCoreModulesFeatures: coreClusterFeatures.idCoreModulesFeatures,
        deletedAt: coreClusterFeatures.deletedAt,
      })
      .from(coreClusterFeatures)
      .where(eq(coreClusterFeatures.idCoreClusterModules, idModulCluster));
    const hidup = new Set(
      existing.filter((r) => r.deletedAt == null).map((r) => r.idCoreModulesFeatures),
    );
    const mati = new Set(
      existing.filter((r) => r.deletedAt != null).map((r) => r.idCoreModulesFeatures),
    );
    const diminta = new Set(targetIds);

    // 1) Revive fitur soft-deleted yang masuk lagi dalam set.
    const revive = targetIds.filter((x) => mati.has(x));
    if (revive.length > 0) {
      await tx
        .update(coreClusterFeatures)
        .set({ deletedAt: null, updatedAt: new Date() })
        .where(
          and(
            eq(coreClusterFeatures.idCoreClusterModules, idModulCluster),
            inArray(coreClusterFeatures.idCoreModulesFeatures, revive),
          ),
        );
    }
    // 2) Insert pasangan yang belum pernah ada.
    const baru = targetIds.filter((x) => !hidup.has(x) && !mati.has(x));
    if (baru.length > 0) {
      await tx
        .insert(coreClusterFeatures)
        .values(
          baru.map((idCoreModulesFeatures) => ({
            idCoreClusterModules: idModulCluster,
            idCoreModulesFeatures,
          })),
        )
        .onConflictDoNothing();
    }
    // 3) Soft delete fitur hidup yang hilang dari set.
    const hilang = [...hidup].filter((x) => !diminta.has(x));
    if (hilang.length > 0) {
      await tx
        .update(coreClusterFeatures)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(coreClusterFeatures.idCoreClusterModules, idModulCluster),
            inArray(coreClusterFeatures.idCoreModulesFeatures, hilang),
          ),
        );
    }

    return {
      sebelum: [...hidup].sort((a, b) => a - b),
      sesudah: await this.idsFiturAktif(tx, idModulCluster),
    };
  }

  /** Id modul assignment hidup cluster (urut) — payload audit sync_modul. */
  async idsModulAktif(tx: Tx, id: number): Promise<number[]> {
    const rows = await tx
      .select({ id: coreClusterModules.idCoreModules })
      .from(coreClusterModules)
      .where(
        and(eq(coreClusterModules.idCoreCluster, id), isNull(coreClusterModules.deletedAt)),
      )
      .orderBy(asc(coreClusterModules.idCoreModules));
    return rows.map((r) => r.id);
  }

  /** Id fitur hidup satu baris cluster-modul (urut) — hasil sync fitur. */
  async idsFiturAktif(tx: Tx, idModul: number): Promise<number[]> {
    const rows = await tx
      .select({ id: coreClusterFeatures.idCoreModulesFeatures })
      .from(coreClusterFeatures)
      .where(
        and(
          eq(coreClusterFeatures.idCoreClusterModules, idModul),
          isNull(coreClusterFeatures.deletedAt),
        ),
      )
      .orderBy(asc(coreClusterFeatures.idCoreModulesFeatures));
    return rows.map((r) => r.id);
  }

  /**
   * Baris modul assignment hidup cluster (join `core_modules`, urut `key`)
   * + `fiturIds` per assignment — dipakai GET detail & hasil PUT modul.
   */
  async rowsModul(exec: Db | Tx, id: number): Promise<CoreClusterModulView[]> {
    const modulRows = await exec
      .select({
        id: coreClusterModules.id,
        idCoreModules: coreClusterModules.idCoreModules,
        key: coreModules.key,
        name: coreModules.name,
        tagline: coreModules.tagline,
        enabled: coreModules.enabled,
      })
      .from(coreClusterModules)
      .innerJoin(coreModules, eq(coreModules.id, coreClusterModules.idCoreModules))
      .where(
        and(eq(coreClusterModules.idCoreCluster, id), isNull(coreClusterModules.deletedAt)),
      )
      .orderBy(asc(coreModules.key));

    if (modulRows.length === 0) return [];
    const fiturRows = await exec
      .select({
        idModul: coreClusterFeatures.idCoreClusterModules,
        idFitur: coreClusterFeatures.idCoreModulesFeatures,
      })
      .from(coreClusterFeatures)
      .where(
        and(
          inArray(
            coreClusterFeatures.idCoreClusterModules,
            modulRows.map((m) => m.id),
          ),
          isNull(coreClusterFeatures.deletedAt),
        ),
      )
      .orderBy(asc(coreClusterFeatures.idCoreModulesFeatures));

    const fiturByModul = new Map<number, number[]>();
    for (const f of fiturRows) {
      const list = fiturByModul.get(f.idModul) ?? [];
      list.push(f.idFitur);
      fiturByModul.set(f.idModul, list);
    }
    return modulRows.map((m) => ({
      id: m.id,
      idCoreModules: m.idCoreModules,
      key: m.key,
      name: m.name,
      tagline: m.tagline,
      enabled: m.enabled,
      fiturIds: fiturByModul.get(m.id) ?? [],
    }));
  }
}
