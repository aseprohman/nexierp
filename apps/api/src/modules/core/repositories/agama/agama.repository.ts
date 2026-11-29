/**
 * AgamaRepository — SATU-SATUNYA pengguna schema Drizzle fitur AGAMA modul
 * CORE (kosakata agama resmi, ddl/72-core-agama): master `core_agama`
 * (list/paging, cari hidup, cari hidup by code, insert, patch ber-version,
 * soft delete) — pola persis ClusterRepository.
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (mutasi: repo + audit dalam SATU tx) atau
 * `this.db` untuk baca non-transaksi. Query & mapping BARIS → VIEW di sini
 * (kontrak VIEW = `@nexierp/schemas` core/agama — coreAgamaViewSchema);
 * nilai INSERT/UPDATE (kolom bisnis — version +1, dsb.) dibangun service.
 * Guard bisnis (404/409/400) tetap di service.
 */
import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  eq,
  ilike,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import { coreAgama } from "@/core/database/schema/core";
import {
  buildPage,
  drizzlePageBounds,
  type Page,
  type ParsedPageRequest,
  type PageSort,
  type SortDir,
} from "@/core/common";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type { CoreAgamaListQuery, CoreAgamaView } from "@nexierp/schemas";

/** Alias baris drizzle — mapper view. */
export type AgamaRow = typeof coreAgama.$inferSelect;

/** Whitelist kolom sort list agama — snake_case konvensi FE + camelCase. */
const AGAMA_SORT_COLUMNS = {
  code: coreAgama.code,
  nama: coreAgama.nama,
  urutan: coreAgama.urutan,
  status: coreAgama.status,
  created_at: coreAgama.createdAt,
  createdAt: coreAgama.createdAt,
  updated_at: coreAgama.updatedAt,
  updatedAt: coreAgama.updatedAt,
};

/** `field` (ASC) | `-field` (DESC) → bentuk `PageSort` (konvensi §6). */
function parseSortSpec(sort?: string): PageSort | undefined {
  if (!sort) return undefined;
  const dir: SortDir = sort.startsWith("-") ? "desc" : "asc";
  return { field: sort.replace(/^[+-]/, ""), dir };
}

/** Mapper baris core_agama → view `coreAgamaViewSchema` (waktu ISO-8601). */
export function agamaToView(row: AgamaRow): CoreAgamaView {
  return {
    id: row.id,
    entityId: row.entityId,
    code: row.code,
    nama: row.nama,
    urutan: row.urutan,
    status: row.status,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Ringkasan agama utk audit before/after (snake_case pola tenants). */
export function snapshotAgama(row: AgamaRow) {
  return {
    code: row.code,
    nama: row.nama,
    urutan: row.urutan,
    status: row.status,
    version: row.version,
  };
}

@Injectable()
export class AgamaRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * Daftar agama paging (?page&limit&sort&search&status) — soft-delete
   * aware. Sort whitelist kolom; default urut `urutan`, `id` (uratan
   * dropdown FE).
   */
  async list(query: CoreAgamaListQuery): Promise<Page<CoreAgamaView>> {
    const req: ParsedPageRequest = {
      page: query.page,
      limit: query.limit,
      offset: (query.page - 1) * query.limit,
      sort: parseSortSpec(query.sort),
      filters: {},
    };

    const conds: SQL[] = [isNull(coreAgama.deletedAt)];
    const term = query.search?.trim();
    if (term) {
      const q = `%${term}%`;
      const like = or(ilike(coreAgama.code, q), ilike(coreAgama.nama, q));
      if (like) conds.push(like);
    }
    if (query.status) conds.push(eq(coreAgama.status, query.status));
    const where = and(...conds);

    const bounds = drizzlePageBounds(req, AGAMA_SORT_COLUMNS);
    const rows = await this.db
      .select()
      .from(coreAgama)
      .where(where)
      .orderBy(
        ...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(coreAgama.urutan), asc(coreAgama.id)]),
      )
      .limit(bounds.limit)
      .offset(bounds.offset);

    const [totals] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(coreAgama)
      .where(where);

    return buildPage<CoreAgamaView>(
      rows.map((r) => agamaToView(r)),
      totals?.total ?? 0,
      req,
    );
  }

  /** Baris agama hidup by id — `undefined` bila tidak ada / terhapus. */
  async cariHidup(exec: Db | Tx, id: number): Promise<AgamaRow | undefined> {
    const [row] = await exec
      .select()
      .from(coreAgama)
      .where(and(eq(coreAgama.id, id), isNull(coreAgama.deletedAt)))
      .limit(1);
    return row;
  }

  /** Id agama hidup lain berkode sama — pre-check dup code (409 di service). */
  async cariHidupByKode(exec: Db | Tx, code: string): Promise<{ id: number } | undefined> {
    const [dup] = await exec
      .select({ id: coreAgama.id })
      .from(coreAgama)
      .where(and(eq(coreAgama.code, code), isNull(coreAgama.deletedAt)))
      .limit(1);
    return dup;
  }

  /** Insert agama baru — nilai kolom dibangun service; returning baris penuh. */
  async insert(tx: Tx, values: Omit<typeof coreAgama.$inferInsert, "id">): Promise<AgamaRow> {
    const [row] = await tx.insert(coreAgama).values(values).returning();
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
    set: Partial<Omit<typeof coreAgama.$inferInsert, "id">> &
      Pick<typeof coreAgama.$inferInsert, "version" | "updatedAt">,
  ): Promise<AgamaRow | undefined> {
    const [updated] = await tx
      .update(coreAgama)
      .set(set)
      .where(
        and(eq(coreAgama.id, id), eq(coreAgama.version, version), isNull(coreAgama.deletedAt)),
      )
      .returning();
    return updated;
  }

  /** Soft delete agama (set deleted_at — JANGAN hard delete). */
  async softDelete(tx: Tx, id: number): Promise<void> {
    await tx
      .update(coreAgama)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(coreAgama.id, id), isNull(coreAgama.deletedAt)));
  }
}
