/**
 * GerakanRepository — SATU-SATUNYA pengguna schema Drizzle fitur GERAKAN
 * STOK modul INV (INV-F04/F05/F06/F12): `inv_gerakan_stok` [LINE] +
 * `inv_gerakan_header` [TRANSAKSI — PATCH 09], master `inv_produk` /
 * `inv_kategori_produk` / `inv_lot_serial` / `inv_unit_ukur` /
 * `inv_lokasi_stok` / `inv_gudang` (alias lok_sumber/lok_tujuan + fragmen
 * sql lokasi efektif D-48), lapisan FIFO `inv_lapisan_biaya`, readmodel
 * `inv_saldo_stok` (FEFO/reorder — READ ONLY). Mapping BARIS → VIEW
 * (muatView — kontrak VIEW = `@nexierp/schemas` inv views, GerakanStokView
 * flat D-51) ikut repo.
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (konfirmasi/batal/reservasi: repo + audit
 * + outbox + recompute dalam SATU tx) atau `this.db` untuk baca
 * non-transaksi. Nilai INSERT/UPDATE (kolom bisnis) dibangun service — repo
 * terima `$inferInsert`/set parsial. Query & rawSQL saldo on-hand/dipesan,
 * kandidat lot FEFO, dsb. VERBATIM dari operasi/gerakan.service.ts — tanpa
 * perubahan semantik (rawSQL tidak dikonversi query-builder).
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import {
  DomainError,
  buildPage,
  drizzlePageBounds,
  PageRequest,
  type Page,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import {
  invGerakanHeader,
  invGerakanStok,
  invGudang,
  invJenisLokasi,
  invKategoriProduk,
  invLapisanBiaya,
  invLokasiStok,
  invLotSerial,
  invMetodeValuasi,
  invPelacakan,
  invPenyesuaianStok,
  invPenyesuaianStokItems,
  invProduk,
  invSaldoStok,
  invUnitUkur,
} from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import { KODE_ERROR_INV, type GerakanStokView } from "@nexierp/schemas";

import { JENIS_KELUAR_PINDAH } from "@/modules/inv/domain/gerakan-rules";
import { angka, iso, isoRequired } from "@/modules/inv/shared/inv.views";

/* ------------------------------------------------------------------ */
/* Tipe baris & input (dipakai service via type import)                */
/* ------------------------------------------------------------------ */

/** Baris mentah inv_gerakan_stok (detail). */
export type DetailRow = typeof invGerakanStok.$inferSelect;
/** Baris mentah inv_gerakan_header (dokumen). */
export type HeaderRow = typeof invGerakanHeader.$inferSelect;
/** Baris mentah inv_produk. */
export type ProdukRow = typeof invProduk.$inferSelect;
/** Baris mentah inv_lot_serial. */
export type LotSerialRow = typeof invLotSerial.$inferSelect;
/** Baris mentah inv_lapisan_biaya (FIFO). */
export type LapisanBiayaRow = typeof invLapisanBiaya.$inferSelect;
/** Nilai insert inv_gerakan_header (dibangun service — nomor/status/lokasi). */
export type GerakanHeaderBaru = typeof invGerakanHeader.$inferInsert;
/** Nilai insert inv_gerakan_stok (dibangun service — produk/qty/lot). */
export type GerakanStokBaru = typeof invGerakanStok.$inferInsert;
/** Nilai insert inv_lapisan_biaya (dibangun service — FIFO inbound). */
export type LapisanBiayaBaru = typeof invLapisanBiaya.$inferInsert;
/** Set update inv_gerakan_header (dibangun service — set parsial). */
export type GerakanHeaderUbahSet = Partial<typeof invGerakanHeader.$inferInsert>;
/** Set update inv_gerakan_stok (dibangun service — set parsial). */
export type GerakanStokUbahSet = Partial<typeof invGerakanStok.$inferInsert>;

/** Pasangan detail + header hasil muatRowLengkap. */
export interface PasanganRow {
  detail: DetailRow;
  header: HeaderRow;
}

/* ------------------------------------------------------------------ */
/* Alias join & fragmen sql (verbatim sumber — ±L99-106)               */
/* ------------------------------------------------------------------ */

const sumberRef = alias(invLokasiStok, "lok_sumber");
const tujuanRef = alias(invLokasiStok, "lok_tujuan");
// Alias konteks penyesuaian — enrichment baris ADJ (muatView).
const adjHeader = alias(invPenyesuaianStok, "adj_header");
const adjItem = alias(invPenyesuaianStokItems, "adj_item");
const gudangSumberRef = alias(invGudang, "gd_sumber");
const gudangTujuanRef = alias(invGudang, "gd_tujuan");

/** Kondisi join lokasi efektif: baris override (PENYESUAIAN) else header (D-48). */
const lokasiSumberEfektif = sql`COALESCE(${invGerakanStok.idLokasiSumber}, ${invGerakanHeader.idLokasiSumber})`;
const lokasiTujuanEfektif = sql`COALESCE(${invGerakanStok.idLokasiTujuan}, ${invGerakanHeader.idLokasiTujuan})`;

@Injectable()
export class GerakanRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* -------------------------------------------------------------- */
  /* Baca — list / view                                              */
  /* -------------------------------------------------------------- */

  /** Daftar gerakan — filter jenis/status/produk/gudang + search nomor. */
  async list(exec: Db | Tx, query: unknown): Promise<Page<GerakanStokView>> {
    const req = PageRequest.fromQuery(query);
    const jenis = req.filters["jenis"] || undefined;
    const status = req.filters["status"] || undefined;
    const idProduk = req.filters["idProduk"] ? Number(req.filters["idProduk"]) : undefined;
    const idGudang = req.filters["idGudang"] ? Number(req.filters["idGudang"]) : undefined;
    const search = req.filters["search"] || undefined;

    const where = and(
      isNull(invGerakanStok.deletedAt),
      jenis
        ? eq(invGerakanHeader.jenis, jenis as (typeof invGerakanHeader.jenis.enumValues)[number])
        : undefined,
      // status=TERBUKA — pseudo-filter worklist (bukan nilai enum): semua
      // status non-final (DRAFT/MENUNGGU_STOK/TERJADWAL/SEBAGIAN).
      status === "TERBUKA"
        ? sql`${invGerakanHeader.status} NOT IN ('SELESAI', 'BATAL')`
        : status
          ? eq(invGerakanHeader.status, status as (typeof invGerakanHeader.status.enumValues)[number])
          : undefined,
      idProduk ? eq(invGerakanStok.idInvProduk, idProduk) : undefined,
      idGudang
        ? or(
            eq(sumberRef.idInvGudang, idGudang),
            eq(tujuanRef.idInvGudang, idGudang),
          )
        : undefined,
      search ? ilike(invGerakanHeader.nomorDokumen, `%${search}%`) : undefined,
    );

    const bounds = drizzlePageBounds(req, {
      nomor_dokumen: invGerakanHeader.nomorDokumen,
      nomorDokumen: invGerakanHeader.nomorDokumen, // alias camelCase FE (header sortable)
      tanggal_jadwal: invGerakanHeader.tanggalJadwal,
      created_at: invGerakanStok.createdAt,
      createdAt: invGerakanStok.createdAt,
      updatedAt: invGerakanStok.updatedAt,
    });

    const rows = await exec
      .select({ id: invGerakanStok.id })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .innerJoin(
        sumberRef,
        sql`${sumberRef.id} = ${lokasiSumberEfektif}`,
      )
      .innerJoin(
        tujuanRef,
        sql`${tujuanRef.id} = ${lokasiTujuanEfektif}`,
      )
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(invGerakanStok.id)]))
      .limit(bounds.limit)
      .offset(bounds.offset);

    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .innerJoin(
        sumberRef,
        sql`${sumberRef.id} = ${lokasiSumberEfektif}`,
      )
      .innerJoin(
        tujuanRef,
        sql`${tujuanRef.id} = ${lokasiTujuanEfektif}`,
      )
      .where(where);

    const ids = rows.map((r) => r.id);
    const viewMap = await this.muatView(exec, ids);
    const data = ids.map((id) => viewMap.get(id)!).filter((v) => v != null);
    return buildPage<GerakanStokView>(data, totals?.total ?? 0, req);
  }

  /** Muat view lengkap FLAT (join header + produk/lot/unit/lokasi) — D-51.
   *  Baris ADJ (posting penyesuaian) di-enrich konteks penyesuaian via
   *  `entityIdSumber = "{entityId header}:{id item}"` (pola posting
   *  penyesuaian.service) — join presisi header+item: jenis dokumen,
   *  qty sistem/hitung/selisih utk kolom Baris Terposting. NULL utk
   *  gerakan non-ADJ / item tidak ditemukan. */
  async muatView(exec: Db | Tx, ids: number[]): Promise<Map<number, GerakanStokView>> {
    const map = new Map<number, GerakanStokView>();
    if (ids.length === 0) return map;
    const rows = await exec
      .select({
        g: invGerakanStok,
        h: invGerakanHeader,
        kodeProduk: invProduk.kodeProduk,
        namaProduk: invProduk.nama,
        kodeLot: invLotSerial.kode,
        kodeUnit: invUnitUkur.kode,
        kodeSumber: sumberRef.kode,
        namaSumber: sumberRef.nama,
        kodeTujuan: tujuanRef.kode,
        namaTujuan: tujuanRef.nama,
        idLokasiSumberEfektif: sql<number>`${lokasiSumberEfektif}::int`,
        idLokasiTujuanEfektif: sql<number>`${lokasiTujuanEfektif}::int`,
        jenisPenyesuaian: adjHeader.jenis,
        qtySistem: adjItem.qtySistem,
        qtyHitung: adjItem.qtyHitung,
        qtySelisih: adjItem.qtySelisih,
      })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .innerJoin(invProduk, eq(invProduk.id, invGerakanStok.idInvProduk))
      .leftJoin(invLotSerial, eq(invLotSerial.id, invGerakanStok.idInvLotSerial))
      .innerJoin(invUnitUkur, eq(invUnitUkur.id, invGerakanStok.idInvUnitUkur))
      .innerJoin(sumberRef, sql`${sumberRef.id} = ${lokasiSumberEfektif}`)
      .innerJoin(tujuanRef, sql`${tujuanRef.id} = ${lokasiTujuanEfektif}`)
      // Enrichment baris ADJ — entityIdSumber format "{uuid header}:{id item}".
      .leftJoin(
        adjHeader,
        sql`${adjHeader.entityId}::text = split_part(${invGerakanStok.entityIdSumber}, ':', 1)`,
      )
      .leftJoin(
        adjItem,
        sql`${adjItem.idInvPenyesuaianStok} = ${adjHeader.id}
            AND ${adjItem.id}::text = split_part(${invGerakanStok.entityIdSumber}, ':', 2)`,
      )
      .where(and(inArray(invGerakanStok.id, ids), isNull(invGerakanStok.deletedAt)))
      .orderBy(asc(invGerakanStok.id));
    for (const r of rows) {
      map.set(r.g.id, {
        id: r.g.id,
        nomorDokumen: r.h.nomorDokumen,
        jenis: r.h.jenis,
        status: r.h.status,
        langkah: r.h.langkah,
        totalLangkah: r.h.totalLangkah,
        reservasi: r.h.reservasi,
        idInvProduk: r.g.idInvProduk,
        kodeProduk: r.kodeProduk,
        namaProduk: r.namaProduk,
        idInvLotSerial: r.g.idInvLotSerial,
        kodeLot: r.kodeLot ?? null,
        idInvUnitUkur: r.g.idInvUnitUkur,
        kodeUnit: r.kodeUnit,
        qtyDiminta: r.g.qtyDiminta,
        qtySelesai: r.g.qtySelesai,
        idLokasiSumber: r.idLokasiSumberEfektif,
        kodeLokasiSumber: r.kodeSumber,
        namaLokasiSumber: r.namaSumber,
        idLokasiTujuan: r.idLokasiTujuanEfektif,
        kodeLokasiTujuan: r.kodeTujuan,
        namaLokasiTujuan: r.namaTujuan,
        nilaiPersatuan: angka(r.g.nilaiPersatuan),
        tanggalJadwal: isoRequired(r.h.tanggalJadwal),
        tanggalSelesai: iso(r.g.tanggalSelesai),
        jenisSumber: r.h.jenisSumber,
        entityIdSumber: r.g.entityIdSumber,
        alasan: r.h.alasan,
        jenisPenyesuaian: r.jenisPenyesuaian ?? null,
        qtySistem: r.qtySistem ?? null,
        qtyHitung: r.qtyHitung ?? null,
        qtySelisih: r.qtySelisih ?? null,
        version: r.g.version,
        createdAt: isoRequired(r.g.createdAt),
        updatedAt: isoRequired(r.g.updatedAt),
      });
    }
    return map;
  }

  /* -------------------------------------------------------------- */
  /* Guard baris (fail berkode — dipakai service sebelum mutasi)      */
  /* -------------------------------------------------------------- */

  /** Muat pasangan detail+header — 404 INV-018 bila detail tidak ada. */
  async muatRowLengkap(exec: Db | Tx, id: number): Promise<PasanganRow> {
    const [pair] = await exec
      .select({ detail: invGerakanStok, header: invGerakanHeader })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .where(
        and(
          eq(invGerakanStok.id, id),
          isNull(invGerakanStok.deletedAt),
          isNull(invGerakanHeader.deletedAt),
        ),
      )
      .limit(1);
    if (!pair) {
      throw DomainError.notFound(
        `Gerakan id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return pair;
  }

  /** Produk hidup by id (`.select()` penuh) — null bila tidak ada. */
  async muatProdukHidup(exec: Db | Tx, id: number): Promise<ProdukRow | null> {
    const [produk] = await exec
      .select()
      .from(invProduk)
      .where(and(eq(invProduk.id, id), isNull(invProduk.deletedAt)))
      .limit(1);
    return produk ?? null;
  }

  /** Produk hidup by id (fail 404 — gerakan manual butuh produk jejak stok). */
  async assertProduk(exec: Db | Tx, id: number): Promise<ProdukRow> {
    const produk = await this.muatProdukHidup(exec, id);
    if (!produk) {
      throw DomainError.notFound(
        `Produk id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return produk;
  }

  /** Lot hidup by id — null bila tidak ada (404 INV-018 di pemanggil). */
  async muatLotById(exec: Db | Tx, lotId: number): Promise<LotSerialRow | null> {
    const [lot] = await exec
      .select()
      .from(invLotSerial)
      .where(and(eq(invLotSerial.id, lotId), isNull(invLotSerial.deletedAt)))
      .limit(1);
    return lot ?? null;
  }

  /* -------------------------------------------------------------- */
  /* Baca — master pendukung konfirmasi/valuasi                      */
  /* -------------------------------------------------------------- */

  /** Kolom valuasi produk (kategori + harga_biaya) by id produk. */
  async muatProdukValuasi(
    exec: Db | Tx,
    idProduk: number,
  ): Promise<{ kategoriId: number; hargaBiaya: string | null } | undefined> {
    const [produkRow] = await exec
      .select({
        kategoriId: invProduk.idInvKategoriProduk,
        hargaBiaya: invProduk.hargaBiaya,
      })
      .from(invProduk)
      .where(and(eq(invProduk.id, idProduk), isNull(invProduk.deletedAt)))
      .limit(1);
    return produkRow;
  }

  /**
   * Tulis balik harga_biaya produk hidup (AVCO D-28 — set dibangun service
   * konfirmasi; verbatim update invProduk operasi/gerakan.service.ts).
   */
  async updateProdukHargaBiaya(
    exec: Db | Tx,
    id: number,
    set: { hargaBiaya: string; updatedAt: Date },
  ): Promise<void> {
    await exec
      .update(invProduk)
      .set(set)
      .where(and(eq(invProduk.id, id), isNull(invProduk.deletedAt)));
  }

  /** Kebijakan pelacakan + metode valuasi kategori produk by id kategori. */
  async muatKategoriValuasi(
    exec: Db | Tx,
    idKategori: number,
  ): Promise<
    {
      pelacakan: (typeof invPelacakan.enumValues)[number];
      metodeValuasi: (typeof invMetodeValuasi.enumValues)[number];
    } | undefined
  > {
    const [kategoriRow] = await exec
      .select({
        pelacakan: invKategoriProduk.kebijakanPelacakan,
        metodeValuasi: invKategoriProduk.metodeValuasi,
      })
      .from(invKategoriProduk)
      .where(and(eq(invKategoriProduk.id, idKategori), isNull(invKategoriProduk.deletedAt)))
      .limit(1);
    return kategoriRow;
  }

  /** Lokasi sumber+tujuan (id/kode/jenis) hidup by sekumpulan id. */
  async muatLokasiStok(
    exec: Db | Tx,
    ids: number[],
  ): Promise<Array<{ id: number; kode: string; jenis: (typeof invJenisLokasi.enumValues)[number] }>> {
    return exec
      .select({ id: invLokasiStok.id, kode: invLokasiStok.kode, jenis: invLokasiStok.jenis })
      .from(invLokasiStok)
      .where(
        and(
          inArray(invLokasiStok.id, ids),
          isNull(invLokasiStok.deletedAt),
        ),
      );
  }

  /** Jenis lokasi (tanpa filter deleted — verbatim valuasi PENYESUAIAN). */
  async muatJenisLokasi(
    exec: Db | Tx,
    ids: number[],
  ): Promise<Array<{ id: number; jenis: (typeof invJenisLokasi.enumValues)[number] }>> {
    return exec
      .select({ id: invLokasiStok.id, jenis: invLokasiStok.jenis })
      .from(invLokasiStok)
      .where(inArray(invLokasiStok.id, ids));
  }

  /** Gudang pemilik satu lokasi (id_inv_gudang) — null bila lokasi absen. */
  async muatGudangIdLokasi(
    exec: Db | Tx,
    idLokasi: number,
  ): Promise<{ gudangId: number | null } | undefined> {
    const [lokasi] = await exec
      .select({ gudangId: invLokasiStok.idInvGudang })
      .from(invLokasiStok)
      .where(eq(invLokasiStok.id, idLokasi))
      .limit(1);
    return lokasi;
  }

  /* -------------------------------------------------------------- */
  /* Saldo & FEFO — rawSQL verbatim (tanpa konversi query-builder)   */
  /* -------------------------------------------------------------- */

  /**
   * Saldo cukup? — on-hand dari Σ gerakan SELESAI (lokasi efektif D-48,
   * sumber internal) minus qty yang sudah dikonfirmasi gerakan terbuka lain
   * pada lokasi sama.
   */
  async saldoCukup(
    exec: Db | Tx,
    idLokasi: number,
    idProduk: number,
    idLot: number | null,
    butuhQty: number,
  ): Promise<boolean> {
    // Saldo efektif dari Σ gerakan SELESAI sisi internal (masuk di tujuan,
    // keluar di sumber) — tanpa menyentuh READMODEL (konsisten recompute).
    const result = await exec.execute(sql`
      SELECT COALESCE(SUM(CASE
        WHEN COALESCE(g.id_lokasi_tujuan, h.id_lokasi_tujuan) = ${idLokasi} THEN g.qty_selesai
        WHEN COALESCE(g.id_lokasi_sumber, h.id_lokasi_sumber) = ${idLokasi} THEN -g.qty_selesai
        ELSE 0 END), 0)::int AS on_hand
      FROM inv_gerakan_stok g
      JOIN inv_gerakan_header h ON h.id = g.id_inv_gerakan_header
      JOIN inv_lokasi_stok lt ON lt.id = COALESCE(g.id_lokasi_tujuan, h.id_lokasi_tujuan)
      JOIN inv_lokasi_stok ls ON ls.id = COALESCE(g.id_lokasi_sumber, h.id_lokasi_sumber)
      WHERE g.id_inv_produk = ${idProduk}
        AND h.status = 'SELESAI' AND g.deleted_at IS NULL AND h.deleted_at IS NULL
        AND (lt.jenis = 'INTERNAL' OR ls.jenis = 'INTERNAL')
        AND (g.id_inv_lot_serial IS NOT DISTINCT FROM ${idLot})
    `);
    const row = (result.rows as Array<{ on_hand: number }>)[0];
    return Number(row?.on_hand ?? 0) >= butuhQty;
  }

  /**
   * Kandidat lot FEFO (D-31) — lot saldo tertua di lokasi sumber (join
   * READMODEL saldo per lot, qty_on_hand > 0, ORDER tanggal_kedaluwarsa NULLS
   * LAST). Penyaringan mode CFG-INV-02 BLOKIR dilakukan pemanggil (service).
   */
  async cariKandidatLotFefo(
    exec: Db | Tx,
    idLokasiSumber: number,
    idProduk: number,
  ): Promise<Array<{ id: number; status: string }>> {
    const result = await exec.execute(sql`
      SELECT lot.id::int AS id, lot.status::text AS status
      FROM inv_lot_serial lot
      JOIN inv_saldo_stok s ON s.id_inv_lot_serial = lot.id AND s.deleted_at IS NULL
      WHERE lot.id_inv_produk = ${idProduk}
        AND lot.deleted_at IS NULL
        AND lot.status <> 'HABIS'
        AND s.qty_on_hand > 0
        AND s.id_inv_lokasi_stok = ${idLokasiSumber}
      ORDER BY lot.tanggal_kedaluwarsa ASC NULLS LAST, lot.id ASC
    `);
    return result.rows as Array<{ id: number; status: string }>;
  }

  /** Saldo on-hand produk pada SATU lokasi internal (Σ gerakan SELESAI masuk —
   *  semantik persis CTE `masuk` recompute saldo, termasuk filter lokasi hidup). */
  async saldoOnHandInternal(
    exec: Db | Tx,
    idLokasi: number,
    idProduk: number,
  ): Promise<number> {
    const result = await exec.execute(sql`
      SELECT COALESCE(SUM(g.qty_selesai), 0)::int AS n
      FROM inv_gerakan_stok g
      JOIN inv_gerakan_header h ON h.id = g.id_inv_gerakan_header
      JOIN inv_lokasi_stok lt ON lt.id = COALESCE(g.id_lokasi_tujuan, h.id_lokasi_tujuan)
      WHERE COALESCE(g.id_lokasi_tujuan, h.id_lokasi_tujuan) = ${idLokasi}
        AND g.id_inv_produk = ${idProduk}
        AND h.status = 'SELESAI' AND g.deleted_at IS NULL AND h.deleted_at IS NULL
        AND lt.deleted_at IS NULL
        AND lt.jenis = 'INTERNAL'
    `);
    const row = (result.rows as Array<{ n: number }>)[0];
    return Number(row?.n ?? 0);
  }

  /**
   * Saldo efektif utk reservasi (D-29) = on-hand − dipesan DOKUMEN LAIN pada
   * (lokasi sumber, produk, lot) — dipesan lain = dokumen keluar/pindah
   * terbuka TERJADWAL/SEBAGIAN ATAU TERRESERVASI (header ≠ dokumen ini).
   */
  async saldoEfektifReservasi(
    exec: Db | Tx,
    idLokasi: number,
    idProduk: number,
    idLot: number | null,
    kecualiHeaderId: number,
  ): Promise<number> {
    const onHand = await exec.execute(sql`
      SELECT COALESCE(SUM(CASE
        WHEN COALESCE(g.id_lokasi_tujuan, h.id_lokasi_tujuan) = ${idLokasi} THEN g.qty_selesai
        WHEN COALESCE(g.id_lokasi_sumber, h.id_lokasi_sumber) = ${idLokasi} THEN -g.qty_selesai
        ELSE 0 END), 0)::int AS on_hand
      FROM inv_gerakan_stok g
      JOIN inv_gerakan_header h ON h.id = g.id_inv_gerakan_header
      JOIN inv_lokasi_stok lt ON lt.id = COALESCE(g.id_lokasi_tujuan, h.id_lokasi_tujuan)
      JOIN inv_lokasi_stok ls ON ls.id = COALESCE(g.id_lokasi_sumber, h.id_lokasi_sumber)
      WHERE g.id_inv_produk = ${idProduk}
        AND h.status = 'SELESAI' AND g.deleted_at IS NULL AND h.deleted_at IS NULL
        AND (lt.jenis = 'INTERNAL' OR ls.jenis = 'INTERNAL')
        AND (g.id_inv_lot_serial IS NOT DISTINCT FROM ${idLot})
    `);
    const dipesan = await exec.execute(sql`
      SELECT COALESCE(SUM(g.qty_diminta - g.qty_selesai), 0)::int AS n
      FROM inv_gerakan_stok g
      JOIN inv_gerakan_header h ON h.id = g.id_inv_gerakan_header
      WHERE COALESCE(g.id_lokasi_sumber, h.id_lokasi_sumber) = ${idLokasi}
        AND g.id_inv_produk = ${idProduk}
        AND g.deleted_at IS NULL AND h.deleted_at IS NULL
        AND h.id <> ${kecualiHeaderId}
        AND h.jenis IN ('PENGIRIMAN', 'TRANSFER_INTERNAL', 'SCRAP', 'PRODUKSI')
        AND (h.status IN ('TERJADWAL', 'SEBAGIAN') OR h.reservasi = 'TERRESERVASI')
        AND (g.id_inv_lot_serial IS NOT DISTINCT FROM ${idLot})
    `);
    const onHandN = Number((onHand.rows as Array<{ on_hand: number }>)[0]?.on_hand ?? 0);
    const dipesanN = Number((dipesan.rows as Array<{ n: number }>)[0]?.n ?? 0);
    return onHandN - dipesanN;
  }

  /**
   * Serial sudah terpakai pada gerakan keluar lain (INV-009) — SELESAI,
   * jenis keluar/pindah, lot sama, bukan baris ini — null bila aman.
   */
  async cariSerialTerpakai(
    exec: Db | Tx,
    lotId: number,
    kecualiDetailId: number,
  ): Promise<{ id: number } | null> {
    const [dipakai] = await exec
      .select({ id: invGerakanStok.id })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .where(
        and(
          eq(invGerakanStok.idInvLotSerial, lotId),
          eq(invGerakanHeader.status, "SELESAI"),
          inArray(invGerakanHeader.jenis, JENIS_KELUAR_PINDAH),
          isNull(invGerakanStok.deletedAt),
          sql`${invGerakanStok.id} <> ${kecualiDetailId}`,
        ),
      )
      .limit(1);
    return dipakai ?? null;
  }

  /* -------------------------------------------------------------- */
  /* Tulis — header / detail / lapisan FIFO                          */
  /* -------------------------------------------------------------- */

  /** Insert header gerakan (nomor & status dibangun service) → baris lengkap. */
  async insertHeader(exec: Db | Tx, nilai: GerakanHeaderBaru): Promise<HeaderRow> {
    const [header] = await exec.insert(invGerakanHeader).values(nilai).returning();
    return header;
  }

  /** Insert baris detail gerakan → baris lengkap. */
  async insertDetail(exec: Db | Tx, nilai: GerakanStokBaru): Promise<DetailRow> {
    const [row] = await exec.insert(invGerakanStok).values(nilai).returning();
    return row;
  }

  /** Update detail gerakan hidup by id (set dibangun service) → baris baru. */
  async updateDetailById(
    exec: Db | Tx,
    id: number,
    set: GerakanStokUbahSet,
  ): Promise<DetailRow | undefined> {
    const [updated] = await exec
      .update(invGerakanStok)
      .set(set)
      .where(and(eq(invGerakanStok.id, id), isNull(invGerakanStok.deletedAt)))
      .returning();
    return updated;
  }

  /** Update header hidup by id — where id + deleted_at IS NULL (tanpa returning). */
  async updateHeaderHidup(exec: Db | Tx, id: number, set: GerakanHeaderUbahSet): Promise<void> {
    await exec
      .update(invGerakanHeader)
      .set(set)
      .where(and(eq(invGerakanHeader.id, id), isNull(invGerakanHeader.deletedAt)));
  }

  /** Update header hidup by id dengan RETURNING (batal dokumen). */
  async updateHeaderHidupReturning(
    exec: Db | Tx,
    id: number,
    set: GerakanHeaderUbahSet,
  ): Promise<HeaderRow | undefined> {
    const [updatedHeader] = await exec
      .update(invGerakanHeader)
      .set(set)
      .where(and(eq(invGerakanHeader.id, id), isNull(invGerakanHeader.deletedAt)))
      .returning();
    return updatedHeader;
  }

  /** Update header by id — where id saja (derive status D-49, tanpa returning). */
  async updateHeaderById(exec: Db | Tx, id: number, set: GerakanHeaderUbahSet): Promise<void> {
    await exec
      .update(invGerakanHeader)
      .set(set)
      .where(eq(invGerakanHeader.id, id));
  }

  /** Insert lapisan biaya FIFO inbound (nilai dibangun service). */
  async insertLapisanBiaya(exec: Db | Tx, nilai: LapisanBiayaBaru): Promise<void> {
    await exec.insert(invLapisanBiaya).values(nilai);
  }

  /**
   * Lapisan FIFO belum habis (qty_terpakai < qty_masuk) — tertua dulu; baris
   * dikunci FOR UPDATE agar konsumsi paralel tidak dobel.
   */
  async listLapisanFifoKunci(
    exec: Db | Tx,
    idProduk: number,
    lotId: number | null,
  ): Promise<LapisanBiayaRow[]> {
    return exec
      .select()
      .from(invLapisanBiaya)
      .where(
        and(
          eq(invLapisanBiaya.idInvProduk, idProduk),
          lotId != null
            ? eq(invLapisanBiaya.idInvLotSerial, lotId)
            : isNull(invLapisanBiaya.idInvLotSerial),
          isNull(invLapisanBiaya.deletedAt),
          sql`${invLapisanBiaya.qtyTerpakai} < ${invLapisanBiaya.qtyMasuk}`,
        ),
      )
      .orderBy(asc(invLapisanBiaya.tanggalMasuk), asc(invLapisanBiaya.id))
      .for("update");
  }

  /** Konsumsi lapisan FIFO — qty_terpakai += qty, version +1 (increment SQL). */
  async tambahQtyTerpakaiLapisan(
    exec: Db | Tx,
    id: number,
    qty: number,
    sekarang: Date,
  ): Promise<void> {
    await exec
      .update(invLapisanBiaya)
      .set({
        qtyTerpakai: sql`${invLapisanBiaya.qtyTerpakai} + ${qty}`,
        version: sql`${invLapisanBiaya.version} + 1`,
        updatedAt: sekarang,
      })
      .where(and(eq(invLapisanBiaya.id, id), isNull(invLapisanBiaya.deletedAt)));
  }

  /* -------------------------------------------------------------- */
  /* Agregat progres & reorder (M27)                                 */
  /* -------------------------------------------------------------- */

  /**
   * Agregat progres baris satu header (D-49): total, selesai, adaProgres —
   * STATUS DOKUMEN di-derive dari sini.
   */
  async muatAggProgresHeader(
    exec: Db | Tx,
    idHeader: number,
  ): Promise<{ total: number; selesai: number; adaProgres: number } | undefined> {
    const [agg] = await exec
      .select({
        total: sql<number>`count(*)::int`,
        selesai: sql<number>`count(*) FILTER (WHERE ${invGerakanStok.qtySelesai} >= ${invGerakanStok.qtyDiminta})::int`,
        adaProgres: sql<number>`count(*) FILTER (WHERE ${invGerakanStok.qtySelesai} > 0 AND ${invGerakanStok.qtySelesai} < ${invGerakanStok.qtyDiminta})::int`,
      })
      .from(invGerakanStok)
      .where(
        and(
          eq(invGerakanStok.idInvGerakanHeader, idHeader),
          isNull(invGerakanStok.deletedAt),
        ),
      );
    return agg;
  }

  /** Produk hidup by id untuk reorder (M27) — null bila tidak ada. */
  async muatProdukReorder(exec: Db | Tx, idProduk: number): Promise<ProdukRow | null> {
    const [produk] = await exec
      .select()
      .from(invProduk)
      .where(and(eq(invProduk.id, idProduk), isNull(invProduk.deletedAt)))
      .limit(1);
    return produk ?? null;
  }

  /** Agregat saldo readmodel satu produk (on-hand & dipesan). */
  async muatSaldoAggProduk(
    exec: Db | Tx,
    idProduk: number,
  ): Promise<{ onHand: number; dipesan: number } | undefined> {
    const [saldo] = await exec
      .select({
        onHand: sql<number>`COALESCE(SUM(${invSaldoStok.qtyOnHand}), 0)::int`,
        dipesan: sql<number>`COALESCE(SUM(${invSaldoStok.qtyDipesan}), 0)::int`,
      })
      .from(invSaldoStok)
      .where(and(eq(invSaldoStok.idInvProduk, idProduk), isNull(invSaldoStok.deletedAt)));
    return saldo;
  }

  /**
   * Idempoten per produk-periode (M27): hitung event reorder yang sudah
   * diterbitkan hari ini (rawSQL verbatim — core_outbox_events).
   */
  async hitungOutboxReorderHariIni(exec: Db | Tx, idProduk: number): Promise<number> {
    const sudah = await exec.execute(sql`
      SELECT count(*)::int AS n FROM core_outbox_events e
      WHERE e.topic = 'inventory.reorder.triggered'
        AND e.created_at::date = CURRENT_DATE
        AND e.payload->>'produkId' = ${String(idProduk)}
    `);
    return Number((sudah.rows as Array<{ n: number }>)[0]?.n ?? 0);
  }
}
