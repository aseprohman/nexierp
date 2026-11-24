/**
 * ModelRepository — SATU-SATUNYA pengguna schema Drizzle fitur MODEL (+
 * HARGA) modul AI (`ai_model` + `ai_model_harga` — mirror
 * `core/database/schema/ai`; ddl/87):
 *  - daftar — list paged ModelAiView (join provider kode+nama; whitelist
 *    sort SORT_COLUMNS; default updatedAt DESC, id DESC; soft-delete aware).
 *  - muatRow / assertRow — baris model hidup by id (FOR UPDATE opsional).
 *  - daftarHarga — Page<HargaAiView> satu model (urut mulaiBerlaku DESC —
 *    harga terbaru dulu); insertHarga — baris historis append (uq
 *    (model, mulai_berlaku) → 23505 → AI-001).
 *  - rowsHargaModel — SEMUA baris harga model (BarisHargaAi — input
 *    pilihHargaBerlakuAi); numeric PG → Number (mapper WAJIB konversi).
 *  - hitungPemakaian — pre-check hapus model (blokir 409 AI-014).
 *  - toView / toHargaView — mapping baris → view `@nexierp/schemas` (G8).
 *
 * Konvensi numeric: budget_bulanan 18,2 + harga 18,6 → number saat baca;
 * string `.toFixed(2)/.toFixed(6)` saat MENULIS kolom numeric. `date`
 * (mulai_berlaku) keluar string "YYYY-MM-DD" langsung (mode string drizzle).
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import {
  buildPage,
  drizzlePageBounds,
  type Page,
  type ParsedPageRequest,
  type SortColumnMap,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { aiModel, aiModelHarga, aiPemakaian, aiProvider } from "@/core/database/schema/ai";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type {
  HargaAiView,
  ModelAiView,
  StatusAktifAi,
} from "@nexierp/schemas";
import type { BarisHargaAi } from "@nexierp/schemas";

import { errTidakDitemukan } from "@/modules/ai/domain/errors";
import { angka, angka0, isoRequired, kodeAi } from "@/modules/ai/shared/views";

/** Baris mentah ai_model (infer schema). */
export type ModelRow = typeof aiModel.$inferSelect;
/** Baris mentah ai_model_harga (infer schema). */
export type HargaRow = typeof aiModelHarga.$inferSelect;
/** Nilai insert ai_model (dibangun service). */
export type ModelBaru = typeof aiModel.$inferInsert;
/** Nilai update ai_model (set parsial — dibangun service). */
export type ModelUbahSet = Partial<typeof aiModel.$inferInsert>;
/** Nilai insert ai_model_harga (dibangun service). */
export type HargaBaru = typeof aiModelHarga.$inferInsert;

/** Whitelist kolom sort list model — asing → 400 VAL-400. */
const SORT_COLUMNS: SortColumnMap = {
  id: aiModel.id,
  kode: aiModel.kode,
  nama: aiModel.nama,
  status: aiModel.status,
  created_at: aiModel.createdAt,
  createdAt: aiModel.createdAt,
  updated_at: aiModel.updatedAt,
  updatedAt: aiModel.updatedAt,
};

/** Pemilihan kolom view list model (join provider sekali — reuse). */
const SELECT_COLUMNS_MODEL = { t: aiModel, providerKode: aiProvider.kode, providerNama: aiProvider.nama };

@Injectable()
export class ModelRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — list paged / baris hidup / harga                          */
  /* ================================================================ */

  /** List paged model (join provider kode+nama). */
  async daftar(
    exec: Db | Tx,
    q: ParsedPageRequest & { idAiProvider?: number; status?: StatusAktifAi },
  ): Promise<Page<ModelAiView>> {
    const where = and(
      isNull(aiModel.deletedAt),
      q.idAiProvider ? eq(aiModel.idAiProvider, q.idAiProvider) : undefined,
      q.status ? eq(aiModel.status, q.status) : undefined,
    );
    const bounds = drizzlePageBounds(q, SORT_COLUMNS);
    const rows = await exec
      .select(SELECT_COLUMNS_MODEL)
      .from(aiModel)
      .innerJoin(aiProvider, eq(aiProvider.id, aiModel.idAiProvider))
      .where(where)
      .orderBy(
        ...(bounds.orderBy.length > 0
          ? bounds.orderBy
          : [desc(aiModel.updatedAt), desc(aiModel.id)]),
      )
      .limit(bounds.limit)
      .offset(bounds.offset);
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(aiModel)
      .where(where);
    return buildPage<ModelAiView>(
      rows.map((r) => this.toView(r.t, r.providerKode, r.providerNama)),
      totals?.total ?? 0,
      q,
    );
  }

  /** Baris model hidup by id — null bila tidak ada. */
  async muatRow(exec: Db | Tx, id: number): Promise<ModelRow | null> {
    const [row] = await exec
      .select()
      .from(aiModel)
      .where(and(eq(aiModel.id, id), isNull(aiModel.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  /** Baris model hidup — fail 404 AI-004; `kunci` → SELECT … FOR UPDATE. */
  async assertRow(exec: Db | Tx, id: number, opsi?: { kunci?: boolean }): Promise<ModelRow> {
    const where = and(eq(aiModel.id, id), isNull(aiModel.deletedAt));
    const [row] = await (opsi?.kunci
      ? exec.select().from(aiModel).where(where).limit(1).for("update")
      : exec.select().from(aiModel).where(where).limit(1));
    if (!row) {
      throw errTidakDitemukan(`Model id ${id} tidak ditemukan (AI-004).`);
    }
    return row;
  }

  /** Baris model hidup + nama kode/nama provider (untuk konteks vendor). */
  async muatDenganProvider(
    exec: Db | Tx,
    id: number,
  ): Promise<{ model: ModelRow; providerKode: string } | null> {
    const [row] = await exec
      .select({ t: aiModel, providerKode: aiProvider.kode })
      .from(aiModel)
      .innerJoin(aiProvider, eq(aiProvider.id, aiModel.idAiProvider))
      .where(and(eq(aiModel.id, id), isNull(aiModel.deletedAt)))
      .limit(1);
    if (!row) return null;
    return { model: row.t, providerKode: row.providerKode };
  }

  /**
   * SEMUA baris harga model (historis — belum/kadaluarsa tetap dibawa;
   * pemilihan berlaku = pilihHargaBerlakuAi di domain) + `idHarga` untuk FK
   * snapshot ledger (id_ai_model_harga NOT NULL). Urut mulaiBerlaku DESC
   * (ix_ai_model_harga_model) — baris terbaru dulu.
   */
  async rowsHargaModel(
    exec: Db | Tx,
    idModel: number,
  ): Promise<(BarisHargaAi & { idHarga: number })[]> {
    const rows = await exec
      .select({
        idHarga: aiModelHarga.id,
        mulaiBerlaku: aiModelHarga.mulaiBerlaku,
        hargaInput1m: aiModelHarga.hargaInput1m,
        hargaCache1m: aiModelHarga.hargaCache1m,
        hargaCacheTulis1m: aiModelHarga.hargaCacheTulis1m,
        hargaOutput1m: aiModelHarga.hargaOutput1m,
      })
      .from(aiModelHarga)
      .where(and(eq(aiModelHarga.idAiModel, idModel), isNull(aiModelHarga.deletedAt)))
      .orderBy(desc(aiModelHarga.mulaiBerlaku));
    return rows.map((r) => ({
      idHarga: r.idHarga,
      mulaiBerlaku: r.mulaiBerlaku,
      hargaInput1m: angka0(r.hargaInput1m),
      hargaCache1m: angka0(r.hargaCache1m),
      hargaCacheTulis1m: angka0(r.hargaCacheTulis1m),
      hargaOutput1m: angka0(r.hargaOutput1m),
    }));
  }

  /** List paged harga satu model (join model kode+nama; mulaiBerlaku DESC). */
  async daftarHarga(
    exec: Db | Tx,
    q: ParsedPageRequest,
    idModel: number,
  ): Promise<Page<HargaAiView>> {
    const where = and(
      eq(aiModelHarga.idAiModel, idModel),
      isNull(aiModelHarga.deletedAt),
    );
    const rows = await exec
      .select({ t: aiModelHarga, modelKode: aiModel.kode, modelNama: aiModel.nama })
      .from(aiModelHarga)
      .innerJoin(aiModel, eq(aiModel.id, aiModelHarga.idAiModel))
      .where(where)
      .orderBy(desc(aiModelHarga.mulaiBerlaku), desc(aiModelHarga.id))
      .limit(q.limit)
      .offset(q.offset);
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(aiModelHarga)
      .where(where);
    return buildPage<HargaAiView>(
      rows.map((r) => this.toHargaView(r.t, r.modelKode, r.modelNama)),
      totals?.total ?? 0,
      q,
    );
  }

  /** Baris harga by id + kode/nama model — null bila tidak ada. */
  async muatHargaView(
    exec: Db | Tx,
    id: number,
  ): Promise<HargaAiView | null> {
    const [row] = await exec
      .select({ t: aiModelHarga, modelKode: aiModel.kode, modelNama: aiModel.nama })
      .from(aiModelHarga)
      .innerJoin(aiModel, eq(aiModel.id, aiModelHarga.idAiModel))
      .where(eq(aiModelHarga.id, id))
      .limit(1);
    if (!row) return null;
    return this.toHargaView(row.t, row.modelKode, row.modelNama);
  }

  /** Jumlah baris ai_pemakaian model (blokir hapus AI-014 — riwayat biaya). */
  async hitungPemakaian(exec: Db | Tx, idModel: number): Promise<number> {
    const [row] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(aiPemakaian)
      .where(
        and(eq(aiPemakaian.idAiModel, idModel), isNull(aiPemakaian.deletedAt)),
      );
    return row?.n ?? 0;
  }

  /** Kode model hidup (provider, kode) — pre-check duplikat; null bila bebas. */
  async cariKodeHidup(
    exec: Db | Tx,
    idProvider: number,
    kode: string,
  ): Promise<ModelRow | null> {
    const [row] = await exec
      .select()
      .from(aiModel)
      .where(
        and(
          eq(aiModel.idAiProvider, idProvider),
          eq(aiModel.kode, kode),
          isNull(aiModel.deletedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /* ================================================================ */
  /* Mutasi — model (ber-version) + harga (append historis)           */
  /* ================================================================ */

  /** Insert model baru (entity_id dibangun service); 23505 → 409 AI-001. */
  async insertRow(exec: Db | Tx, nilai: ModelBaru): Promise<ModelRow> {
    try {
      const [row] = await exec.insert(aiModel).values(nilai).returning();
      return row;
    } catch (err) {
      const bentrok = kodeAi(
        err,
        `Kode model "${String(nilai.kode)}" sudah dipakai provider ini (AI-001).`,
      );
      if (bentrok) throw bentrok;
      throw err;
    }
  }

  /**
   * Update model hidup ber-version (STD-07) — undefined bila versi berubah
   * (pemanggil → 409 AI-003); 23505 (kode hidup) → AI-001.
   */
  async updateHidup(
    exec: Db | Tx,
    id: number,
    expectedVersion: number,
    set: ModelUbahSet,
  ): Promise<ModelRow | undefined> {
    try {
      const [updated] = await exec
        .update(aiModel)
        .set({ ...set, updatedAt: new Date() })
        .where(
          and(
            eq(aiModel.id, id),
            eq(aiModel.version, expectedVersion),
            isNull(aiModel.deletedAt),
          ),
        )
        .returning();
      return updated;
    } catch (err) {
      const bentrok = kodeAi(err, `Kode model sudah dipakai provider ini (AI-001).`);
      if (bentrok) throw bentrok;
      throw err;
    }
  }

  /** Hapus lunak model ber-version — undefined bila versi berubah (AI-003). */
  async softDeleteHidup(
    exec: Db | Tx,
    id: number,
    expectedVersion: number,
  ): Promise<{ id: number } | undefined> {
    const [deleted] = await exec
      .update(aiModel)
      .set({ deletedAt: new Date(), version: expectedVersion + 1, updatedAt: new Date() })
      .where(
        and(
          eq(aiModel.id, id),
          eq(aiModel.version, expectedVersion),
          isNull(aiModel.deletedAt),
        ),
      )
      .returning({ id: aiModel.id });
    return deleted;
  }

  /**
   * INSERT baris harga BARU (harga lama tidak pernah di-update — historis;
   * perubahan harga = baris mulaiBerlaku baru). uq (model, mulai_berlaku)
   * race/pre-check → 409 AI-001.
   */
  async insertHarga(exec: Db | Tx, nilai: HargaBaru): Promise<HargaRow> {
    try {
      const [row] = await exec.insert(aiModelHarga).values(nilai).returning();
      return row;
    } catch (err) {
      const bentrok = kodeAi(
        err,
        `Harga model tanggal ${String(nilai.mulaiBerlaku)} sudah ada — harga tidak pernah ditimpa, pakai tanggal berlaku lain (AI-001).`,
      );
      if (bentrok) throw bentrok;
      throw err;
    }
  }

  /* ================================================================ */
  /**
   * Model AKTIF pertama yang kodenya ada di daftar (urutan daftar =
   * prioritas pemanggil — resolusi model WA chatbot via facade AI).
   */
  async findAktifPertamaByKode(
    kodeList: readonly string[],
  ): Promise<{ id: number; kode: string } | null> {
    const rows = await this.db
      .select({ id: aiModel.id, kode: aiModel.kode })
      .from(aiModel)
      .where(
        and(
          isNull(aiModel.deletedAt),
          eq(aiModel.status, "AKTIF"),
          inArray(aiModel.kode, [...kodeList]),
        ),
      )
      .limit(10);
    for (const kode of kodeList) {
      const row = rows.find((r) => r.kode === kode);
      if (row) return row;
    }
    return null;
  }

  /* Mapping baris → view (kunci persis packages/schemas views)       */
  /* ================================================================ */

  /** Baris model + nama provider → ModelAiView (budgetBulanan number|null). */
  toView(row: ModelRow, providerKode: string, providerNama: string): ModelAiView {
    return {
      id: row.id,
      entityId: row.entityId,
      idAiProvider: row.idAiProvider,
      providerKode,
      providerNama,
      kode: row.kode,
      nama: row.nama,
      konteksWindow: row.konteksWindow,
      maxOutput: row.maxOutput,
      budgetBulanan: angka(row.budgetBulanan),
      mataUang: row.mataUang,
      status: row.status,
      keterangan: row.keterangan,
      version: row.version,
      createdAt: isoRequired(row.createdAt),
      updatedAt: isoRequired(row.updatedAt),
    };
  }

  /** Baris harga + nama model → HargaAiView (mulaiBerlaku string date PG). */
  toHargaView(row: HargaRow, modelKode: string, modelNama: string): HargaAiView {
    return {
      id: row.id,
      entityId: row.entityId,
      idAiModel: row.idAiModel,
      modelKode,
      modelNama,
      mulaiBerlaku: row.mulaiBerlaku,
      hargaInput1m: angka0(row.hargaInput1m),
      hargaCache1m: angka0(row.hargaCache1m),
      hargaCacheTulis1m: angka0(row.hargaCacheTulis1m),
      hargaOutput1m: angka0(row.hargaOutput1m),
      sumberHarga: row.sumberHarga,
      createdAt: isoRequired(row.createdAt),
    };
  }
}
