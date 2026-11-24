/**
 * PemakaianRepository — SATU-SATUNYA pengguna schema Drizzle fitur
 * PEMAKAIAN modul AI (`ai_pemakaian` — ledger biaya LLM append-only;
 * mirror `core/database/schema/ai`; ddl/87):
 *  - daftar — list paged PemakaianAiView (join provider+model; filter
 *    idAiModel/sumber/hasil/rentang waktu; sort default waktu DESC).
 *    VIEW TANPA kolom token & TANPA snapshot harga (keputusan pemilik
 *    2026-11-23 — API/FE hanya mengekspos nilai uang).
 *  - insertBaris / muatView — tulis + baca kembali view (join penuh).
 *  - sumBiayaBulanIniModel — realisasi budget model bulan berjalan
 *    (pre-check panggilan — service memakai cekatBudget).
 *  - rekap — agregat SQL bulan kalendar berjalan (per model bulan ini +
 *    total per model; per sumber bulan ini; total bulan & keseluruhan).
 *
 * Semua method menerima executor `Db | Tx`.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, desc, eq, gte, isNull, lte, sql, type SQL } from "drizzle-orm";

import {
  buildPage,
  drizzlePageBounds,
  type Page,
  type ParsedPageRequest,
  type SortColumnMap,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { aiModel, aiPemakaian, aiProvider } from "@/core/database/schema/ai";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type {
  HasilPanggilanAi,
  PemakaianAiView,
} from "@nexierp/schemas";

import { angka0, isoRequired } from "@/modules/ai/shared/views";

/** Baris mentah ai_pemakaian (infer schema). */
export type PemakaianRow = typeof aiPemakaian.$inferSelect;
/** Nilai insert ai_pemakaian (dibangun service — snapshot harga+faktor). */
export type PemakaianBaru = typeof aiPemakaian.$inferInsert;

/** Whitelist kolom sort list pemakaian — asing → 400 VAL-400. */
const SORT_COLUMNS: SortColumnMap = {
  id: aiPemakaian.id,
  waktu: aiPemakaian.waktu,
  biaya: aiPemakaian.biaya,
  sumber: aiPemakaian.sumber,
  hasil: aiPemakaian.hasil,
};

/** Pemilihan kolom view pemakaian (join provider+model — reuse list/detail). */
const SELECT_COLUMNS_VIEW = {
  t: aiPemakaian,
  providerKode: aiProvider.kode,
  providerNama: aiProvider.nama,
  modelKode: aiModel.kode,
  modelNama: aiModel.nama,
};

/** Filter daftar (dibangun service dari pemakaianAiFilterSchema). */
export interface PemakaianFilter {
  idAiModel?: number;
  sumber?: string;
  hasil?: HasilPanggilanAi;
  /** Tanggal UTC inklusif (YYYY-MM-DD) — dipakai `waktu >= tanggal`. */
  waktuAwal?: string;
  /** Tanggal UTC inklusif — dipakai `waktu < tanggal + 1 hari`. */
  waktuAkir?: string;
}

/** Baris agregat per model (bulanan + total) — dibentuk rekap(). */
export interface RekapPerModelRow {
  idAiModel: number;
  modelKode: string;
  modelNama: string;
  providerKode: string;
  providerNama: string;
  mataUang: string;
  budgetBulanan: string | null;
  biayaBulanIni: string;
  biayaTotal: string;
}

/** Baris agregat per sumber bulan berjalan — dibentuk rekap(). */
export interface RekapPerSumberRow {
  sumber: string;
  biayaBulanIni: string;
  jumlahPanggilan: number;
}

@Injectable()
export class PemakaianRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — list paged / view tunggal                                 */
  /* ================================================================ */

  /** List paged pemakaian (view TANPA token/snapshot harga). */
  async daftar(
    exec: Db | Tx,
    q: ParsedPageRequest,
    f: PemakaianFilter,
  ): Promise<Page<PemakaianAiView>> {
    const where = and(
      isNull(aiPemakaian.deletedAt),
      f.idAiModel ? eq(aiPemakaian.idAiModel, f.idAiModel) : undefined,
      f.sumber ? eq(aiPemakaian.sumber, f.sumber) : undefined,
      f.hasil ? eq(aiPemakaian.hasil, f.hasil) : undefined,
      f.waktuAwal ? gte(aiPemakaian.waktu, new Date(`${f.waktuAwal}T00:00:00.000Z`)) : undefined,
      f.waktuAkir ? lte(aiPemakaian.waktu, new Date(`${f.waktuAkir}T23:59:59.999Z`)) : undefined,
    );
    const bounds = drizzlePageBounds(q, SORT_COLUMNS);
    const rows = await exec
      .select(SELECT_COLUMNS_VIEW)
      .from(aiPemakaian)
      .innerJoin(aiProvider, eq(aiProvider.id, aiPemakaian.idAiProvider))
      .innerJoin(aiModel, eq(aiModel.id, aiPemakaian.idAiModel))
      .where(where)
      .orderBy(
        ...(bounds.orderBy.length > 0
          ? bounds.orderBy
          : [desc(aiPemakaian.waktu), desc(aiPemakaian.id)]),
      )
      .limit(bounds.limit)
      .offset(bounds.offset);
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(aiPemakaian)
      .where(where);
    return buildPage<PemakaianAiView>(
      rows.map((r) => this.toView(r.t, r.providerKode, r.providerNama, r.modelKode, r.modelNama)),
      totals?.total ?? 0,
      q,
    );
  }

  /** View satu baris by id (join provider+model) — null bila tidak ada. */
  async muatView(exec: Db | Tx, id: number): Promise<PemakaianAiView | null> {
    const [row] = await exec
      .select(SELECT_COLUMNS_VIEW)
      .from(aiPemakaian)
      .innerJoin(aiProvider, eq(aiProvider.id, aiPemakaian.idAiProvider))
      .innerJoin(aiModel, eq(aiModel.id, aiPemakaian.idAiModel))
      .where(eq(aiPemakaian.id, id))
      .limit(1);
    if (!row) return null;
    return this.toView(row.t, row.providerKode, row.providerNama, row.modelKode, row.modelNama);
  }

  /* ================================================================ */
  /* Tulis — ledger append-only                                       */
  /* ================================================================ */

  /** Insert baris ledger (entity_id + snapshot dibangun service). */
  async insertBaris(exec: Db | Tx, nilai: PemakaianBaru): Promise<PemakaianRow> {
    const [row] = await exec.insert(aiPemakaian).values(nilai).returning();
    return row;
  }

  /* ================================================================ */
  /* Agregat — budget & rekap                                         */
  /* ================================================================ */

  /** SUM biaya model untuk bulan kalendar berjalan (realisasi budget). */
  async sumBiayaBulanIniModel(exec: Db | Tx, idModel: number): Promise<number> {
    const [row] = await exec
      .select({ total: sql<string | null>`coalesce(sum(${aiPemakaian.biaya}), 0)` })
      .from(aiPemakaian)
      .where(
        and(
          isNull(aiPemakaian.deletedAt),
          eq(aiPemakaian.idAiModel, idModel),
          gte(aiPemakaian.waktu, sql`date_trunc('month', now())`),
        ),
      );
    return angka0(row?.total);
  }

  /**
   * Agregat rekap bulan kalendar berjalan — TIGA query:
   *  (a) per model: SUM(biaya) bulan ini + SUM total + profil model
   *      (kode/nama/provider/budget/mata_uang) — hanya model PERNAH dipakai;
   *  (b) per sumber: SUM+COUNT bulan ini;
   *  (c) label bulan (YYYY-MM, UTC server DB — date_trunc month).
   */
  async rekap(
    exec: Db | Tx,
  ): Promise<{
    bulan: string;
    perModel: RekapPerModelRow[];
    perSumber: RekapPerSumberRow[];
  }> {
    const awalBulan: SQL = sql`date_trunc('month', now())`;
    const basisWhere = isNull(aiPemakaian.deletedAt);

    const perModel = await exec
      .select({
        idAiModel: aiModel.id,
        modelKode: aiModel.kode,
        modelNama: aiModel.nama,
        providerKode: aiProvider.kode,
        providerNama: aiProvider.nama,
        mataUang: aiModel.mataUang,
        budgetBulanan: aiModel.budgetBulanan,
        biayaBulanIni: sql<string>`coalesce(sum(${aiPemakaian.biaya}) filter (where ${aiPemakaian.waktu} >= ${awalBulan}), 0)`,
        biayaTotal: sql<string>`coalesce(sum(${aiPemakaian.biaya}), 0)`,
      })
      .from(aiPemakaian)
      .innerJoin(aiModel, eq(aiModel.id, aiPemakaian.idAiModel))
      .innerJoin(aiProvider, eq(aiProvider.id, aiPemakaian.idAiProvider))
      .where(basisWhere)
      .groupBy(
        aiModel.id,
        aiModel.kode,
        aiModel.nama,
        aiProvider.kode,
        aiProvider.nama,
        aiModel.mataUang,
        aiModel.budgetBulanan,
      )
      .orderBy(aiModel.kode);

    const perSumber = await exec
      .select({
        sumber: aiPemakaian.sumber,
        biayaBulanIni: sql<string>`coalesce(sum(${aiPemakaian.biaya}) filter (where ${aiPemakaian.waktu} >= ${awalBulan}), 0)`,
        jumlahPanggilan: sql<number>`count(*) filter (where ${aiPemakaian.waktu} >= ${awalBulan})::int`,
      })
      .from(aiPemakaian)
      .where(basisWhere)
      .groupBy(aiPemakaian.sumber)
      .orderBy(aiPemakaian.sumber);

    const [label] = await exec
      .select({ bulan: sql<string>`to_char(date_trunc('month', now()), 'YYYY-MM')` })
      .from(aiPemakaian)
      .limit(1);

    return {
      // Label bulan tetap dihitung meski ledger kosong (from dual gaya PG —
      // select konstanta tanpa FROM tidak lewat drizzle; pakai baris mana pun
      // ATAU hitung di service bila kosong).
      bulan: label?.bulan ?? "",
      perModel,
      perSumber,
    };
  }

  /** SUM biaya bulan berjalan + total keseluruhan (kartu KPI atas rekap). */
  async totalBulanDanKeseluruhan(
    exec: Db | Tx,
  ): Promise<{ totalBulanIni: number; totalKeseluruhan: number }> {
    const awalBulan: SQL = sql`date_trunc('month', now())`;
    const [row] = await exec
      .select({
        totalBulanIni: sql<string>`coalesce(sum(${aiPemakaian.biaya}) filter (where ${aiPemakaian.waktu} >= ${awalBulan}), 0)`,
        totalKeseluruhan: sql<string>`coalesce(sum(${aiPemakaian.biaya}), 0)`,
      })
      .from(aiPemakaian)
      .where(isNull(aiPemakaian.deletedAt));
    return {
      totalBulanIni: angka0(row?.totalBulanIni),
      totalKeseluruhan: angka0(row?.totalKeseluruhan),
    };
  }

  /* ================================================================ */
  /* Mapping baris → view (kunci persis packages/schemas views)       */
  /* ================================================================ */

  /**
   * Baris ledger → PemakaianAiView — TANPA token & TANPA snapshot harga
   * (keputusan pemilik 2026-11-23): faktor/biayaDasar/biaya (uang) saja.
   */
  toView(
    row: PemakaianRow,
    providerKode: string,
    providerNama: string,
    modelKode: string,
    modelNama: string,
  ): PemakaianAiView {
    return {
      id: row.id,
      entityId: row.entityId,
      providerKode,
      providerNama,
      modelKode,
      modelNama,
      mataUang: row.mataUang,
      faktorMarkup: angka0(row.faktorMarkup),
      biayaDasar: angka0(row.biayaDasar),
      biaya: angka0(row.biaya),
      hasil: row.hasil,
      sumber: row.sumber,
      entityIdSumber: row.entityIdSumber,
      durasiMs: row.durasiMs,
      waktu: isoRequired(row.waktu),
    };
  }
}
