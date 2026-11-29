/**
 * JadwalHitungRepository — SATU-SATUNYA pengguna schema Drizzle fitur JADWAL
 * HITUNG (patch 04 — P1 #7) modul INV: penjadwalan cycle count per
 * gudang/lokasi + eksekusi generate draft `inv_penyesuaian_stok` jenis
 * CYCLE_COUNT (count sheet: qty_sistem dari saldo READMODEL, qty_hitung 0 —
 * approval tetap lewat alur penyesuaian biasa, SoD terjaga). Query/alias/
 * mapper DI SALIN VERBATIM dari operasi/jadwal-hitung.service.ts — tanpa
 * perubahan semantik. Aturan murni `batasJatuhTempo` TIDAK di sini (milik
 * `@/modules/inv/domain/jadwal-rules`); audit/penomoran tetap di service.
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (create/update/remove/generate: repo +
 * audit dalam SATU tx) atau `this.db` untuk baca non-transaksi. Nilai
 * INSERT/UPDATE (kolom bisnis) dibangun service — query & row→View di sini.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { DomainError, buildPage, drizzlePageBounds, type Page, type PageRequest } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import {
  invGudang,
  invJadwalHitung,
  invLokasiStok,
  invPenyesuaianStok,
  invPenyesuaianStokItems,
  invProduk,
  invSaldoStok,
} from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import { KODE_ERROR_INV, type JadwalHitungView } from "@nexierp/schemas";

import { iso, isoRequired } from "@/modules/inv/shared/inv.views";

/** Alias gudang/lokasi utk daftar & detail jadwal (kode cermin). */
const gudangRef = alias(invGudang, "jh_gudang");
const lokasiRef = alias(invLokasiStok, "jh_lokasi");

/* ------------------------------------------------------------------ */
/* Tipe baris & input (dipakai service via type import)                */
/* ------------------------------------------------------------------ */

/** Baris mentah inv_jadwal_hitung. */
export type JadwalRow = typeof invJadwalHitung.$inferSelect;
/** Nilai enum frekuensi (turunan schema Drizzle — union sama dgn FrekuensiHitung). */
export type Frekuensi = JadwalRow["frekuensi"];
/** Baris mentah inv_penyesuaian_stok (header CYCLE_COUNT hasil generate). */
export type PenyesuaianStokRow = typeof invPenyesuaianStok.$inferSelect;

/** Nilai insert inv_jadwal_hitung (dibangun service — entityId/kode/kolom bisnis). */
export type JadwalHitungBaru = typeof invJadwalHitung.$inferInsert;
/** Nilai update inv_jadwal_hitung (set parsial dibangun service — patch/soft delete/stamp generate). */
export type JadwalHitungUbahSet = Partial<typeof invJadwalHitung.$inferInsert>;
/** Nilai insert inv_penyesuaian_stok header CYCLE_COUNT (dibangun service). */
export type PenyesuaianStokBaru = typeof invPenyesuaianStok.$inferInsert;
/** Nilai insert inv_penyesuaian_stok_items (count sheet — dibangun service dari saldo). */
export type PenyesuaianItemBaru = typeof invPenyesuaianStokItems.$inferInsert;

/** Filter daftar jadwal — parsed service dari filter paging. */
export type JadwalListFilter = {
  idGudang?: number;
  aktif?: string;
  search?: string;
};

/** Baris detail jadwal (JOIN kode gudang/lokasi) — input mapper view. */
export type JadwalDetailRow = {
  j: JadwalRow;
  kodeGudang: string;
  kodeLokasi: string | null;
};

/** Baris saldo lingkup hitung (JOIN produk — snapshot qty/biaya/nama). */
export type SaldoLingkupRow = {
  idProduk: number;
  idLot: number | null;
  idLokasi: number;
  qtyOnHand: number;
  idUnit: number;
  hargaBiaya: string | null;
  namaProduk: string;
};

/* ------------------------------------------------------------------ */
/* Mapper baris → view                                                 */
/* ------------------------------------------------------------------ */

/** Mapper baris jadwal (+ kode gudang/lokasi join) → JadwalHitungView (kunci cermin views.ts). */
export function toJadwalHitungView(
  row: JadwalRow,
  kodeGudang: string,
  kodeLokasi: string | null,
): JadwalHitungView {
  return {
    id: row.id,
    kode: row.kode,
    nama: row.nama,
    idInvGudang: row.idInvGudang,
    kodeGudang,
    idInvLokasiStok: row.idInvLokasiStok,
    kodeLokasi,
    frekuensi: row.frekuensi,
    hariEksekusi: row.hariEksekusi,
    aktif: row.aktif,
    terakhirDibuatPada: iso(row.terakhirDibuatPada),
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

@Injectable()
export class JadwalHitungRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — daftar / detail                                           */
  /* ================================================================ */

  /** Daftar jadwal paging — filter gudang/aktif + search kode/nama. */
  async listJadwal(
    exec: Db | Tx,
    filter: JadwalListFilter,
    req: PageRequest,
  ): Promise<Page<JadwalHitungView>> {
    const { idGudang, aktif, search } = filter;
    const where = and(
      isNull(invJadwalHitung.deletedAt),
      idGudang ? eq(invJadwalHitung.idInvGudang, idGudang) : undefined,
      aktif === "1" || aktif === "true"
        ? eq(invJadwalHitung.aktif, true)
        : aktif === "0" || aktif === "false"
          ? eq(invJadwalHitung.aktif, false)
          : undefined,
      search
        ? sql`(${invJadwalHitung.kode} ILIKE ${`%${search}%`} OR ${invJadwalHitung.nama} ILIKE ${`%${search}%`})`
        : undefined,
    );

    const bounds = drizzlePageBounds(req, {
      kode: invJadwalHitung.kode,
      created_at: invJadwalHitung.createdAt,
      createdAt: invJadwalHitung.createdAt,
      updatedAt: invJadwalHitung.updatedAt,
    });

    const rows = await exec
      .select({
        j: invJadwalHitung,
        kodeGudang: gudangRef.kode,
        kodeLokasi: lokasiRef.kode,
      })
      .from(invJadwalHitung)
      .innerJoin(gudangRef, eq(gudangRef.id, invJadwalHitung.idInvGudang))
      .leftJoin(lokasiRef, eq(lokasiRef.id, invJadwalHitung.idInvLokasiStok))
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(invJadwalHitung.kode)]))
      .limit(bounds.limit)
      .offset(bounds.offset);

    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invJadwalHitung)
      .where(where);

    const data = rows.map((r) => toJadwalHitungView(r.j, r.kodeGudang, r.kodeLokasi));
    return buildPage<JadwalHitungView>(data, totals?.total ?? 0, req);
  }

  /** Muat satu jadwal (JOIN kode gudang/lokasi) → view; null bila tidak ada (404 di service). */
  async muatViewById(exec: Db | Tx, id: number): Promise<JadwalHitungView | null> {
    const [row] = await exec
      .select({
        j: invJadwalHitung,
        kodeGudang: gudangRef.kode,
        kodeLokasi: lokasiRef.kode,
      })
      .from(invJadwalHitung)
      .innerJoin(gudangRef, eq(gudangRef.id, invJadwalHitung.idInvGudang))
      .leftJoin(lokasiRef, eq(lokasiRef.id, invJadwalHitung.idInvLokasiStok))
      .where(and(eq(invJadwalHitung.id, id), isNull(invJadwalHitung.deletedAt)))
      .limit(1);
    if (!row) return null;
    return toJadwalHitungView(row.j, row.kodeGudang, row.kodeLokasi);
  }

  /* ================================================================ */
  /* Guard baris (fail berkode — dipakai service sebelum mutasi)      */
  /* ================================================================ */

  /** Jadwal hidup wajib ada — fail 404 INV-018 bila tidak ada / terhapus. */
  async assertAda(exec: Db | Tx, id: number): Promise<JadwalRow> {
    const [row] = await exec
      .select()
      .from(invJadwalHitung)
      .where(and(eq(invJadwalHitung.id, id), isNull(invJadwalHitung.deletedAt)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Jadwal hitung id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /** Kode jadwal bebas (unique global, soft-delete aware) — fail 409 bila dipakai. */
  async assertKodeBebas(exec: Db | Tx, kode: string, kecualiId?: number): Promise<void> {
    const [dupe] = await exec
      .select({ id: invJadwalHitung.id })
      .from(invJadwalHitung)
      .where(
        and(
          eq(invJadwalHitung.kode, kode),
          isNull(invJadwalHitung.deletedAt),
          kecualiId ? sql`${invJadwalHitung.id} <> ${kecualiId}` : undefined,
        ),
      )
      .limit(1);
    if (dupe) {
      throw DomainError.conflict(`Kode jadwal '${kode}' sudah dipakai.`);
    }
  }

  /* ================================================================ */
  /* Tulis — jadwal                                                   */
  /* ================================================================ */

  /** Insert jadwal baru → baris lengkap (entityId/kode/kolom bisnis dibangun service). */
  async insertJadwal(exec: Db | Tx, nilai: JadwalHitungBaru): Promise<JadwalRow> {
    const [row] = await exec.insert(invJadwalHitung).values(nilai).returning();
    return row;
  }

  /**
   * Update jadwal hidup by id — set dibangun pemanggil (patch + version +1,
   * soft delete `{ deletedAt, updatedAt }`, stamp generate
   * `{ terakhirDibuatPada, version, updatedAt }`).
   */
  async updateJadwalById(exec: Db | Tx, id: number, set: JadwalHitungUbahSet): Promise<void> {
    await exec
      .update(invJadwalHitung)
      .set(set)
      .where(and(eq(invJadwalHitung.id, id), isNull(invJadwalHitung.deletedAt)));
  }

  /* ================================================================ */
  /* Generate cycle count                                             */
  /* ================================================================ */

  /** Id lokasi INTERNAL hidup satu gudang — lingkup hitung bila jadwal tanpa lokasi terpilih. */
  async listLokasiInternalGudang(exec: Db | Tx, idGudang: number): Promise<{ id: number }[]> {
    return exec
      .select({ id: invLokasiStok.id })
      .from(invLokasiStok)
      .where(
        and(
          eq(invLokasiStok.idInvGudang, idGudang),
          eq(invLokasiStok.jenis, "INTERNAL"),
          isNull(invLokasiStok.deletedAt),
        ),
      );
  }

  /**
   * Items count sheet dari READMODEL saldo — qty_sistem = on-hand (>0),
   * JOIN produk utk unit/biaya/nama snapshot; urut id stabil.
   */
  async listSaldoLingkupHitung(exec: Db | Tx, lokasiIds: number[]): Promise<SaldoLingkupRow[]> {
    return exec
      .select({
        idProduk: invSaldoStok.idInvProduk,
        idLot: invSaldoStok.idInvLotSerial,
        idLokasi: invSaldoStok.idInvLokasiStok,
        qtyOnHand: invSaldoStok.qtyOnHand,
        idUnit: invProduk.idInvUnitUkur,
        hargaBiaya: invProduk.hargaBiaya,
        namaProduk: invProduk.nama,
      })
      .from(invSaldoStok)
      .innerJoin(invProduk, eq(invProduk.id, invSaldoStok.idInvProduk))
      .where(
        and(
          inArray(invSaldoStok.idInvLokasiStok, lokasiIds),
          isNull(invSaldoStok.deletedAt),
          isNull(invProduk.deletedAt),
          sql`${invSaldoStok.qtyOnHand} > 0`,
        ),
      )
      .orderBy(asc(invSaldoStok.id));
  }

  /** Insert header draft inv_penyesuaian_stok CYCLE_COUNT → baris lengkap (nilai dibangun service). */
  async insertPenyesuaianHeader(
    exec: Db | Tx,
    nilai: PenyesuaianStokBaru,
  ): Promise<PenyesuaianStokRow> {
    const [header] = await exec.insert(invPenyesuaianStok).values(nilai).returning();
    return header;
  }

  /** Insert satu baris count sheet inv_penyesuaian_stok_items (nilai dibangun service). */
  async insertPenyesuaianItem(exec: Db | Tx, nilai: PenyesuaianItemBaru): Promise<void> {
    await exec.insert(invPenyesuaianStokItems).values(nilai);
  }
}
