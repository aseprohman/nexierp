/**
 * ProviderRepository — SATU-SATUNYA pengguna schema Drizzle fitur PROVIDER
 * modul AI (`ai_provider` — mirror `core/database/schema/ai`; ddl/87):
 *  - daftar — list paged view (whitelist sort SORT_COLUMNS; default
 *    updatedAt DESC, id DESC; soft-delete aware `deletedAt IS NULL`);
 *    view TIDAK PERNAH memuat api_key — hanya boolean `apiKeyDisimpan`.
 *  - muatRow / assertRow — baris hidup by id; `kunci` → SELECT … FOR UPDATE.
 *  - insertRow / updateHidup / softDeleteHidup — mutasi ber-version (STD-07);
 *    uq partial hidup `uq_ai_provider_kode_hidup` → 23505 dinaikkan `kodeAi`
 *    (AI-001, 409).
 *  - hitungModelHidup — pre-check hapus provider (blokir 409 AI-013).
 *  - toView — mapping baris → view `@nexierp/schemas` (kunci persis; G8).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (panggilan di luar tx memakai this.db).
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, desc, eq, isNull, sql } from "drizzle-orm";

import {
  buildPage,
  drizzlePageBounds,
  type Page,
  type ParsedPageRequest,
  type SortColumnMap,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { aiModel, aiProvider } from "@/core/database/schema/ai";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type { ProviderAiView, StatusKonfigurasiAi } from "@nexierp/schemas";

import { errTidakDitemukan } from "@/modules/ai/domain/errors";
import { isoRequired, kodeAi } from "@/modules/ai/shared/views";

/** Baris mentah ai_provider (infer schema — satu sumber drizzle). */
export type ProviderRow = typeof aiProvider.$inferSelect;
/** Nilai insert ai_provider (dibangun service). */
export type ProviderBaru = typeof aiProvider.$inferInsert;
/** Nilai update ai_provider (set parsial — dibangun service). */
export type ProviderUbahSet = Partial<typeof aiProvider.$inferInsert>;

/**
 * Whitelist kolom sort list provider (aturan bentuk 9 — artefak query repo
 * sah di sini). Asing → 400 VAL-400 (drizzlePageBounds).
 */
const SORT_COLUMNS: SortColumnMap = {
  id: aiProvider.id,
  kode: aiProvider.kode,
  nama: aiProvider.nama,
  status: aiProvider.status,
  created_at: aiProvider.createdAt,
  createdAt: aiProvider.createdAt,
  updated_at: aiProvider.updatedAt,
  updatedAt: aiProvider.updatedAt,
};

@Injectable()
export class ProviderRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — list paged / baris hidup                                  */
  /* ================================================================ */

  /** List paged provider (view TANPA api_key — hanya `apiKeyDisimpan`). */
  async daftar(
    exec: Db | Tx,
    q: ParsedPageRequest & { status?: StatusKonfigurasiAi },
  ): Promise<Page<ProviderAiView>> {
    const where = and(
      isNull(aiProvider.deletedAt),
      q.status ? eq(aiProvider.status, q.status) : undefined,
    );
    const bounds = drizzlePageBounds(q, SORT_COLUMNS);
    const rows = await exec
      .select()
      .from(aiProvider)
      .where(where)
      .orderBy(
        ...(bounds.orderBy.length > 0
          ? bounds.orderBy
          : [desc(aiProvider.updatedAt), desc(aiProvider.id)]),
      )
      .limit(bounds.limit)
      .offset(bounds.offset);
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(aiProvider)
      .where(where);
    return buildPage<ProviderAiView>(
      rows.map((row) => this.toView(row)),
      totals?.total ?? 0,
      q,
    );
  }

  /** Baris provider hidup by id — null bila tidak ada (soft-delete disiplin). */
  async muatRow(exec: Db | Tx, id: number): Promise<ProviderRow | null> {
    const [row] = await exec
      .select()
      .from(aiProvider)
      .where(and(eq(aiProvider.id, id), isNull(aiProvider.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  /**
   * Baris provider hidup — fail 404 AI-004; `kunci` → SELECT … FOR UPDATE
   * (dipakai service di dalam tx mutasi ber-version).
   */
  async assertRow(exec: Db | Tx, id: number, opsi?: { kunci?: boolean }): Promise<ProviderRow> {
    const where = and(eq(aiProvider.id, id), isNull(aiProvider.deletedAt));
    const [row] = await (opsi?.kunci
      ? exec.select().from(aiProvider).where(where).limit(1).for("update")
      : exec.select().from(aiProvider).where(where).limit(1));
    if (!row) {
      throw errTidakDitemukan(`Provider id ${id} tidak ditemukan (AI-004).`);
    }
    return row;
  }

  /** Kode provider hidup yang sama (pre-check duplikat) — null bila bebas. */
  async cariKodeHidup(exec: Db | Tx, kode: string): Promise<ProviderRow | null> {
    const [row] = await exec
      .select()
      .from(aiProvider)
      .where(and(eq(aiProvider.kode, kode), isNull(aiProvider.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  /** Jumlah model hidup yang menaut provider ini (blokir hapus AI-013). */
  async hitungModelHidup(exec: Db | Tx, idProvider: number): Promise<number> {
    const [row] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(aiModel)
      .where(and(eq(aiModel.idAiProvider, idProvider), isNull(aiModel.deletedAt)));
    return row?.n ?? 0;
  }

  /* ================================================================ */
  /* Mutasi — insert / update ber-version / hapus lunak               */
  /* ================================================================ */

  /**
   * Insert provider baru (entity_id dibangun service). 23505
   * uq_ai_provider_kode_hidup (race lawan pre-check) → 409 AI-001.
   */
  async insertRow(exec: Db | Tx, nilai: ProviderBaru): Promise<ProviderRow> {
    try {
      const [row] = await exec.insert(aiProvider).values(nilai).returning();
      return row;
    } catch (err) {
      const bentrok = kodeAi(
        err,
        `Kode provider "${String(nilai.kode)}" sudah dipakai baris hidup (AI-001).`,
      );
      if (bentrok) throw bentrok;
      throw err;
    }
  }

  /**
   * Update baris hidup ber-version (STD-07): where id + version = versi
   * harapan + deleted_at IS NULL. Undefined bila versi berubah (pemanggil
   * memutuskan 409 AI-003); 23505 (kode hidup) → AI-001.
   */
  async updateHidup(
    exec: Db | Tx,
    id: number,
    expectedVersion: number,
    set: ProviderUbahSet,
  ): Promise<ProviderRow | undefined> {
    try {
      const [updated] = await exec
        .update(aiProvider)
        .set({ ...set, updatedAt: new Date() })
        .where(
          and(
            eq(aiProvider.id, id),
            eq(aiProvider.version, expectedVersion),
            isNull(aiProvider.deletedAt),
          ),
        )
        .returning();
      return updated;
    } catch (err) {
      const bentrok = kodeAi(err, `Kode provider sudah dipakai baris hidup lain (AI-001).`);
      if (bentrok) throw bentrok;
      throw err;
    }
  }

  /** Hapus lunak ber-version — undefined bila versi berubah (pemanggil → AI-003). */
  async softDeleteHidup(
    exec: Db | Tx,
    id: number,
    expectedVersion: number,
  ): Promise<{ id: number } | undefined> {
    const [deleted] = await exec
      .update(aiProvider)
      .set({ deletedAt: new Date(), version: expectedVersion + 1, updatedAt: new Date() })
      .where(
        and(
          eq(aiProvider.id, id),
          eq(aiProvider.version, expectedVersion),
          isNull(aiProvider.deletedAt),
        ),
      )
      .returning({ id: aiProvider.id });
    return deleted;
  }

  /* ================================================================ */
  /* Mapping baris → view (kunci persis packages/schemas views)       */
  /* ================================================================ */

  /**
   * Baris → ProviderAiView — api_key TIDAK PERNAH keluar (BR01 write-only);
   * `apiKeyDisimpan` = penanda boolean sudah tersimpan (terenkripsi).
   */
  toView(row: ProviderRow): ProviderAiView {
    return {
      id: row.id,
      entityId: row.entityId,
      kode: row.kode,
      nama: row.nama,
      environment: row.environment,
      baseUrl: row.baseUrl,
      apiKeyDisimpan: row.apiKey != null && row.apiKey !== "",
      status: row.status,
      keterangan: row.keterangan,
      version: row.version,
      createdAt: isoRequired(row.createdAt),
      updatedAt: isoRequired(row.updatedAt),
    };
  }
}
