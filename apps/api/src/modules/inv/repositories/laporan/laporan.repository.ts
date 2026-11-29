/**
 * LaporanRepository — SATU-SATUNYA pengguna schema Drizzle fitur LAPORAN
 * PERSEDIAAN (INV-F14) modul INV: kartu stok, expiring (FEFO), lapisan biaya
 * FIFO (patch 04 — D-27), KPI §2.3 (patch 04), traceability (patch 04),
 * nilai persediaan, backlog picking, daftar reorder. Semua agregat dihitung
 * server-side dari sumber yang sama dengan recompute (gerakan SELESAI +
 * READMODEL saldo) — rekap = Σ detail.
 *
 * Query/alias/rawSQL/mapping DI SALIN VERBATIM dari laporan/laporan.service.ts
 * — tanpa perubahan semantik. Laporan TANPA satu toView: mapping inline yang
 * menyatu dengan query dijadikan fungsi modul-level (susunBarisKartuStok,
 * petakanExpiring, petakanTraceability). Validasi input (DomainError.
 * validation) dan rakitan Page KPI tetap di service — query & baris di sini.
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama atau `this.db` untuk baca non-transaksi.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { buildPage, drizzlePageBounds, type Page, type PageRequest } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import {
  invGerakanHeader,
  invGerakanStok,
  invGudang,
  invKategoriProduk,
  invLapisanBiaya,
  invLokasiStok,
  invLotSerial,
  invPenyesuaianStok,
  invPenyesuaianStokItems,
  invProduk,
  invSaldoStok,
} from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import {
  hitungQtySaranReorder,
  type BacklogRowView,
  type ExpiringRowView,
  type KartuStokRowView,
  type LapisanBiayaView,
  type NilaiPersediaanRowView,
  type ReorderRowView,
  type TraceabilityRowView,
} from "@nexierp/schemas";

import { angka } from "@/modules/inv/shared/inv.views";

/** Alias lokasi sumber/tujuan utk traceability. */
const sumberRef = alias(invLokasiStok, "trc_sumber");
const tujuanRef = alias(invLokasiStok, "trc_tujuan_ref");

/* ------------------------------------------------------------------ */
/* Tipe baris & filter (dipakai service via type import)               */
/* ------------------------------------------------------------------ */

/** Rentang tanggal periode (awal/akhir hari inclusive) — parsed service (rentangTanggal). */
export type RentangLaporan = { awal: Date; akhir: Date };

/** Periode kartu stok — parsed service dari filter paging. */
export type KartuStokPeriode = {
  idProduk: number;
  idLokasi?: number;
  awal: Date;
  akhir: Date;
};

/** Baris mutasi kartu stok (JOIN header + dua lokasi) — input mapper. */
export type KartuStokMutasiRow = {
  g: typeof invGerakanStok.$inferSelect;
  h: typeof invGerakanHeader.$inferSelect;
  jenisSumberLokasi: typeof invLokasiStok.$inferSelect["jenis"];
  jenisTujuanLokasi: string;
  idLokasiSumber: number;
};

/** Baris lot expiring (JOIN produk + READMODEL saldo + gudang) — input mapper. */
export type ExpiringLotRow = {
  lot: typeof invLotSerial.$inferSelect;
  kodeProduk: string;
  namaProduk: string;
  qtyOnHand: number;
  nilaiPersediaan: number;
  kodeGudang: string | null;
};

/** Filter traceability — minimal satu id (produk/lot) divalidasi service. */
export type TraceabilityPeriode = {
  idProduk?: number;
  idLot?: number;
  rentang?: RentangLaporan;
};

/** Baris mutasi traceability (JOIN header + alias lokasi + lot) — input mapper. */
export type TraceabilityMutasiRow = {
  g: typeof invGerakanStok.$inferSelect;
  h: typeof invGerakanHeader.$inferSelect;
  jenisSumberLokasi: typeof invLokasiStok.$inferSelect["jenis"];
  jenisTujuanLokasi: typeof invLokasiStok.$inferSelect["jenis"];
  kodeSumber: string;
  namaSumber: string;
  kodeTujuan: string;
  namaTujuan: string;
  kodeLot: string | null;
};

/** Agregat ketepatan (total vs tepat) — KPI penerimaan/pengiriman. */
export type KetepatanRow = { total: number; tepat: number };

/* ------------------------------------------------------------------ */
/* Mapper baris → view (query-side — fungsi modul-level)               */
/* ------------------------------------------------------------------ */

/**
 * Susun baris kartu stok + saldo berjalan (server-side) — VERBATIM dari
 * LaporanService.kartuStok. Arah baris relatif lokasi yang dilihat:
 *  - masuk : tujuan internal & (sumber non-internal ATAU berbeda lokasi);
 *  - keluar: sumber internal & tujuan berbeda;
 *  - transfer dua sisi di lokasi sama tidak mungkin (sumber ≠ tujuan).
 */
export function susunBarisKartuStok(
  rows: KartuStokMutasiRow[],
  kodeLotById: Map<number, string>,
  saldoAwal: number,
  idLokasi: number | undefined,
): KartuStokRowView[] {
  let saldoBerjalan = saldoAwal;
  const data: KartuStokRowView[] = rows.map((r) => {
    let masuk = 0;
    let keluar = 0;
    const sumberInternal = r.jenisSumberLokasi === "INTERNAL";
    const tujuanInternal = r.jenisTujuanLokasi === "INTERNAL";
    if (sumberInternal && tujuanInternal) {
      // Transfer internal — sisi tergantung lokasi filter (atau keduanya utk
      // kartu lintas lokasi: tampilkan sebagai masuk/keluar terpisah netral).
      if (idLokasi != null) {
        if (r.g.idLokasiTujuan === idLokasi) masuk = r.g.qtySelesai;
        else keluar = r.g.qtySelesai;
      } else {
        masuk = r.g.qtySelesai; // tampilan agregat: masuk (dan keluar sama)
        keluar = r.g.qtySelesai;
      }
    } else if (tujuanInternal) {
      masuk = r.g.qtySelesai; // penerimaan/penyesuaian plus
    } else if (sumberInternal) {
      keluar = r.g.qtySelesai; // pengiriman/scrap/penyesuaian minus
    }
    const nilai = r.g.qtySelesai * Number(r.g.nilaiPersatuan ?? 0);
    saldoBerjalan += masuk - keluar;
    return {
      tanggal: (r.g.tanggalSelesai ?? r.h.tanggalJadwal).toISOString(),
      nomorDokumen: r.h.nomorDokumen,
      jenis: r.h.jenis,
      kodeLot: r.g.idInvLotSerial ? (kodeLotById.get(r.g.idInvLotSerial) ?? null) : null,
      qtyMasuk: masuk,
      qtyKeluar: keluar,
      nilai,
      saldoBerjalan,
    };
  });
  return data;
}

/** Petakan lot expiring → ExpiringRowView (filter qty>0) — VERBATIM dari LaporanService.expiring. */
export function petakanExpiring(rows: ExpiringLotRow[], sekarang: Date): ExpiringRowView[] {
  const msHari = 24 * 60 * 60 * 1000;
  return rows
    .filter((r) => r.qtyOnHand > 0)
    .map((r) => ({
      idInvLotSerial: r.lot.id,
      kodeLot: r.lot.kode,
      idInvProduk: r.lot.idInvProduk,
      kodeProduk: r.kodeProduk,
      namaProduk: r.namaProduk,
      tanggalKedaluwarsa: r.lot.tanggalKedaluwarsa?.toISOString() ?? "",
      status: r.lot.status,
      qtyOnHand: r.qtyOnHand,
      nilaiPersediaan: Number(r.nilaiPersediaan),
      hariTersisa: r.lot.tanggalKedaluwarsa
        ? Math.floor((r.lot.tanggalKedaluwarsa.getTime() - sekarang.getTime()) / msHari)
        : 0,
    }));
}

/**
 * Petakan baris traceability → TraceabilityRowView — VERBATIM dari
 * LaporanService.traceability. MASUK: PENERIMAAN, atau tujuan internal (masuk
 * valuasi — termasuk penyesuaian-plus); KELUAR: keluar/pindah/penyesuaian-minus.
 */
export function petakanTraceability(rows: TraceabilityMutasiRow[]): TraceabilityRowView[] {
  return rows.map((r) => {
    const masuk =
      r.h.jenis === "PENERIMAAN" ||
      (r.jenisTujuanLokasi === "INTERNAL" && r.h.jenis === "PENYESUAIAN");
    return {
      arah: masuk ? "MASUK" : "KELUAR",
      nomorDokumen: r.h.nomorDokumen,
      jenis: r.h.jenis,
      tanggal: (r.g.tanggalSelesai ?? r.h.tanggalJadwal).toISOString(),
      kodeLot: r.kodeLot ?? null,
      qty: r.g.qtySelesai,
      nilaiPersatuan: angka(r.g.nilaiPersatuan),
      kodeLokasiLawan: masuk ? r.kodeSumber : r.kodeTujuan,
      namaLokasiLawan: masuk ? r.namaSumber : r.namaTujuan,
      jenisSumber: r.h.jenisSumber,
      entityIdSumber: r.g.entityIdSumber,
    };
  });
}

@Injectable()
export class LaporanRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Kartu stok — mutasi periode / total / saldo awal / kode lot      */
  /* ================================================================ */

  /**
   * Where mutasi periode kartu stok — gerakan SELESAI hidup yang menyentuh
   * lokasi internal dengan produk tsb (sumber ATAU tujuan) pada rentang
   * tanggal_selesai. Dipakai list & hitung (satu sumber where).
   */
  private kartuStokMutasiWhere(filter: KartuStokPeriode) {
    const { idProduk, idLokasi, awal, akhir } = filter;
    return and(
      eq(invGerakanStok.idInvProduk, idProduk),
      eq(invGerakanHeader.status, "SELESAI"),
      isNull(invGerakanStok.deletedAt),
      gte(invGerakanStok.tanggalSelesai, awal),
      lte(invGerakanStok.tanggalSelesai, akhir),
      idLokasi != null
        ? sql`(COALESCE(${invGerakanStok.idLokasiSumber}, ${invGerakanHeader.idLokasiSumber}) = ${idLokasi} OR COALESCE(${invGerakanStok.idLokasiTujuan}, ${invGerakanHeader.idLokasiTujuan}) = ${idLokasi})`
        : sql`TRUE`,
    );
  }

  /** Baris mutasi kartu stok satu halaman (JOIN header + dua lokasi). */
  async listMutasiKartuStok(
    exec: Db | Tx,
    filter: KartuStokPeriode,
    req: PageRequest,
  ): Promise<KartuStokMutasiRow[]> {
    const mutasiWhere = this.kartuStokMutasiWhere(filter);
    const bounds = drizzlePageBounds(req, {
      tanggal: invGerakanStok.tanggalSelesai,
      nomor: invGerakanHeader.nomorDokumen,
    });
    return exec
      .select({
        g: invGerakanStok,
        h: invGerakanHeader,
        jenisSumberLokasi: invLokasiStok.jenis,
        jenisTujuanLokasi: sql<string>`kartu_tujuan.jenis`,
        idLokasiSumber: invLokasiStok.id,
      })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .innerJoin(invLokasiStok, sql`${invLokasiStok.id} = COALESCE(${invGerakanStok.idLokasiSumber}, ${invGerakanHeader.idLokasiSumber})`)
      .innerJoin(sql`inv_lokasi_stok kartu_tujuan`, sql`kartu_tujuan.id = COALESCE(${invGerakanStok.idLokasiTujuan}, ${invGerakanHeader.idLokasiTujuan})`)
      .where(mutasiWhere)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(invGerakanStok.tanggalSelesai)]))
      .limit(bounds.limit)
      .offset(bounds.offset);
  }

  /** Total baris mutasi kartu stok pada filter yang sama. */
  async hitungMutasiKartuStok(exec: Db | Tx, filter: KartuStokPeriode): Promise<number> {
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .innerJoin(invLokasiStok, sql`${invLokasiStok.id} = COALESCE(${invGerakanStok.idLokasiSumber}, ${invGerakanHeader.idLokasiSumber})`)
      .innerJoin(sql`inv_lokasi_stok kartu_tujuan`, sql`kartu_tujuan.id = COALESCE(${invGerakanStok.idLokasiTujuan}, ${invGerakanHeader.idLokasiTujuan})`)
      .where(this.kartuStokMutasiWhere(filter));
    return totals?.total ?? 0;
  }

  /**
   * Saldo awal periode = Σ gerakan SELESAI sebelum tanggalDari (masuk di
   * tujuan internal, keluar di sumber internal).
   */
  async muatSaldoAwalKartuStok(exec: Db | Tx, filter: KartuStokPeriode): Promise<number> {
    const { idProduk, idLokasi, awal } = filter;
    const [awalRow] = await exec
      .select({
        saldo: sql<number>`COALESCE(SUM(CASE
          WHEN kartu_tujuan.jenis = 'INTERNAL' THEN ${invGerakanStok.qtySelesai}
          WHEN ${invLokasiStok.jenis} = 'INTERNAL' THEN -${invGerakanStok.qtySelesai}
          ELSE 0 END), 0)::int`,
      })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .innerJoin(invLokasiStok, sql`${invLokasiStok.id} = COALESCE(${invGerakanStok.idLokasiSumber}, ${invGerakanHeader.idLokasiSumber})`)
      .innerJoin(sql`inv_lokasi_stok kartu_tujuan`, sql`kartu_tujuan.id = COALESCE(${invGerakanStok.idLokasiTujuan}, ${invGerakanHeader.idLokasiTujuan})`)
      .where(
        and(
          eq(invGerakanStok.idInvProduk, idProduk),
          eq(invGerakanHeader.status, "SELESAI"),
          isNull(invGerakanStok.deletedAt),
          lte(invGerakanStok.tanggalSelesai, awal),
          idLokasi != null
            ? sql`(COALESCE(${invGerakanStok.idLokasiSumber}, ${invGerakanHeader.idLokasiSumber}) = ${idLokasi} OR COALESCE(${invGerakanStok.idLokasiTujuan}, ${invGerakanHeader.idLokasiTujuan}) = ${idLokasi})`
            : sql`TRUE`,
        ),
      );
    return awalRow?.saldo ?? 0;
  }

  /** Kode lot by id set (pra-muat utk mapper kartu stok sinkron). */
  async listKodeLot(exec: Db | Tx, lotIds: number[]): Promise<{ id: number; kode: string }[]> {
    return exec
      .select({ id: invLotSerial.id, kode: invLotSerial.kode })
      .from(invLotSerial)
      .where(inArray(invLotSerial.id, lotIds));
  }

  /* ================================================================ */
  /* Expiring (FEFO)                                                  */
  /* ================================================================ */

  /**
   * Lot mendekati/lewat kedaluwarsa — `batas` = sekarang + ambang hari
   * CFG-INV-12 (dihitung service); filter gudang; qty & nilai dari
   * READMODEL saldo. Petakan hasil via petakanExpiring.
   */
  async listLotExpiring(
    exec: Db | Tx,
    params: { batas: Date; idGudang?: number },
  ): Promise<ExpiringLotRow[]> {
    const { batas, idGudang } = params;
    return exec
      .select({
        lot: invLotSerial,
        kodeProduk: invProduk.kodeProduk,
        namaProduk: invProduk.nama,
        qtyOnHand: sql<number>`COALESCE(SUM(${invSaldoStok.qtyOnHand}), 0)::int`,
        nilaiPersediaan: sql<number>`COALESCE(SUM(${invSaldoStok.nilaiPersediaan}), 0)::numeric`,
        kodeGudang: invGudang.kode,
      })
      .from(invLotSerial)
      .innerJoin(invProduk, eq(invProduk.id, invLotSerial.idInvProduk))
      .leftJoin(
        invSaldoStok,
        and(eq(invSaldoStok.idInvLotSerial, invLotSerial.id), isNull(invSaldoStok.deletedAt)),
      )
      .leftJoin(invLokasiStok, eq(invLokasiStok.id, invSaldoStok.idInvLokasiStok))
      .leftJoin(invGudang, eq(invGudang.id, invLokasiStok.idInvGudang))
      .where(
        and(
          isNull(invLotSerial.deletedAt),
          isNull(invProduk.deletedAt),
          // kedaluwarsa ≤ batas ATAU sudah lewat (dibatasi status lot).
          lte(invLotSerial.tanggalKedaluwarsa, batas),
          idGudang != null ? eq(invLokasiStok.idInvGudang, idGudang) : undefined,
        ),
      )
      .groupBy(
        invLotSerial.id,
        invLotSerial.kode,
        invLotSerial.tanggalKedaluwarsa,
        invLotSerial.status,
        invProduk.kodeProduk,
        invProduk.nama,
        invGudang.kode,
      )
      .orderBy(asc(invLotSerial.tanggalKedaluwarsa));
  }

  /* ================================================================ */
  /* Lapisan biaya FIFO (patch 04 — D-27)                             */
  /* ================================================================ */

  /**
   * Page lapisan biaya FIFO sisa per produk (qty_terpakai < qty_masuk),
   * urut tertua dulu — inspeksi konsumsi FEFO biaya. idInvProduk sudah
   * divalidasi service.
   */
  async listLapisanBiaya(
    exec: Db | Tx,
    idProduk: number,
    req: PageRequest,
  ): Promise<Page<LapisanBiayaView>> {
    const where = and(
      eq(invLapisanBiaya.idInvProduk, idProduk),
      isNull(invLapisanBiaya.deletedAt),
      sql`${invLapisanBiaya.qtyTerpakai} < ${invLapisanBiaya.qtyMasuk}`,
    );
    const bounds = drizzlePageBounds(req, {
      tanggal_masuk: invLapisanBiaya.tanggalMasuk,
      tanggalMasuk: invLapisanBiaya.tanggalMasuk,
      id: invLapisanBiaya.id,
    });
    const rows = await exec
      .select({
        l: invLapisanBiaya,
        kodeProduk: invProduk.kodeProduk,
        kodeLot: invLotSerial.kode,
      })
      .from(invLapisanBiaya)
      .innerJoin(invProduk, eq(invProduk.id, invLapisanBiaya.idInvProduk))
      .leftJoin(invLotSerial, eq(invLotSerial.id, invLapisanBiaya.idInvLotSerial))
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(invLapisanBiaya.tanggalMasuk), asc(invLapisanBiaya.id)]))
      .limit(bounds.limit)
      .offset(bounds.offset);
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invLapisanBiaya)
      .where(where);
    const data: LapisanBiayaView[] = rows.map((r) => ({
      id: r.l.id,
      idInvProduk: r.l.idInvProduk,
      kodeProduk: r.kodeProduk,
      kodeLot: r.kodeLot ?? null,
      nomorDokumenMasuk: r.l.nomorDokumenMasuk,
      tanggalMasuk: r.l.tanggalMasuk.toISOString(),
      qtyMasuk: r.l.qtyMasuk,
      qtyTerpakai: r.l.qtyTerpakai,
      qtySisa: r.l.qtyMasuk - r.l.qtyTerpakai,
      biayaPersatuan: Number(r.l.biayaPersatuan),
    }));
    return buildPage<LapisanBiayaView>(data, totals?.total ?? 0, req);
  }

  /* ================================================================ */
  /* KPI §2.3 (patch 04) — empat agregat terpisah                     */
  /* ================================================================ */

  /**
   * Pembilang penyesuaian DISETUJUI — Σ|qty_selisih × biaya_satuan| pada
   * periode (dipakai AKURASI_STOK & PENYESUAIAN_TAK_TERJELASKAN).
   */
  async muatSelisihPenyesuaianDisetujui(
    exec: Db | Tx,
    rentang: RentangLaporan,
  ): Promise<{ selisihNilai: number } | undefined> {
    const [adj] = await exec
      .select({
        selisihNilai: sql<number>`COALESCE(SUM(ABS(${invPenyesuaianStokItems.qtySelisih} * COALESCE(${invPenyesuaianStokItems.biayaSatuan}, 0))), 0)::numeric`,
      })
      .from(invPenyesuaianStokItems)
      .innerJoin(invPenyesuaianStok, eq(invPenyesuaianStok.id, invPenyesuaianStokItems.idInvPenyesuaianStok))
      .where(
        and(
          eq(invPenyesuaianStok.status, "DISETUJUI"),
          isNull(invPenyesuaianStok.deletedAt),
          isNull(invPenyesuaianStokItems.deletedAt),
          gte(invPenyesuaianStok.tanggalDokumen, rentang.awal),
          lte(invPenyesuaianStok.tanggalDokumen, rentang.akhir),
        ),
      );
    return adj;
  }

  /** Penyebut KPI — nilai persediaan akhir (READMODEL saldo). */
  async muatTotalNilaiPersediaan(exec: Db | Tx): Promise<{ total: number } | undefined> {
    const [nilaiAkhir] = await exec
      .select({
        total: sql<number>`COALESCE(SUM(${invSaldoStok.nilaiPersediaan}), 0)::numeric`,
      })
      .from(invSaldoStok)
      .where(isNull(invSaldoStok.deletedAt));
    return nilaiAkhir;
  }

  /** Ketepatan penerimaan — RCV SELESAI, selesai ≤ jadwal+1 hari vs total periode. */
  async muatKetepatanPenerimaan(
    exec: Db | Tx,
    rentang: RentangLaporan,
  ): Promise<KetepatanRow | undefined> {
    const [rcv] = await exec
      .select({
        total: sql<number>`COUNT(*)::int`,
        tepat: sql<number>`COUNT(*) FILTER (WHERE ${invGerakanStok.tanggalSelesai} <= ${invGerakanHeader.tanggalJadwal} + INTERVAL '1 day')::int`,
      })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .where(
        and(
          eq(invGerakanHeader.jenis, "PENERIMAAN"),
          eq(invGerakanHeader.status, "SELESAI"),
          isNull(invGerakanStok.deletedAt),
          gte(invGerakanStok.tanggalSelesai, rentang.awal),
          lte(invGerakanStok.tanggalSelesai, rentang.akhir),
        ),
      );
    return rcv;
  }

  /** Ketepatan pengiriman — DLV SELESAI pada hari jadwalnya vs total periode. */
  async muatKetepatanPengiriman(
    exec: Db | Tx,
    rentang: RentangLaporan,
  ): Promise<KetepatanRow | undefined> {
    const [dlv] = await exec
      .select({
        total: sql<number>`COUNT(*)::int`,
        tepat: sql<number>`COUNT(*) FILTER (WHERE ${invGerakanStok.tanggalSelesai}::date <= ${invGerakanHeader.tanggalJadwal}::date)::int`,
      })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .where(
        and(
          eq(invGerakanHeader.jenis, "PENGIRIMAN"),
          eq(invGerakanHeader.status, "SELESAI"),
          isNull(invGerakanStok.deletedAt),
          gte(invGerakanStok.tanggalSelesai, rentang.awal),
          lte(invGerakanStok.tanggalSelesai, rentang.akhir),
        ),
      );
    return dlv;
  }

  /* ================================================================ */
  /* Traceability (patch 04)                                          */
  /* ================================================================ */

  /**
   * Where traceability — gerakan SELESAI by produk/lot pada rentang opsional
   * (dipakai list & hitung).
   */
  private traceabilityWhere(filter: TraceabilityPeriode) {
    const { idProduk, idLot, rentang } = filter;
    return and(
      eq(invGerakanHeader.status, "SELESAI"),
      isNull(invGerakanStok.deletedAt),
      idLot != null
        ? eq(invGerakanStok.idInvLotSerial, idLot)
        : eq(invGerakanStok.idInvProduk, idProduk!),
      rentang
        ? and(gte(invGerakanStok.tanggalSelesai, rentang.awal), lte(invGerakanStok.tanggalSelesai, rentang.akhir))
        : undefined,
    );
  }

  /** Page traceability — jejak naik-turun produk/lot (alias sumber/tujuan lokasi). */
  async listTraceability(
    exec: Db | Tx,
    filter: TraceabilityPeriode,
    req: PageRequest,
  ): Promise<Page<TraceabilityRowView>> {
    const where = this.traceabilityWhere(filter);
    const bounds = drizzlePageBounds(req, {
      tanggal: invGerakanStok.tanggalSelesai,
      nomor: invGerakanHeader.nomorDokumen,
    });
    const rows = await exec
      .select({
        g: invGerakanStok,
        h: invGerakanHeader,
        jenisSumberLokasi: sumberRef.jenis,
        jenisTujuanLokasi: tujuanRef.jenis,
        kodeSumber: sumberRef.kode,
        namaSumber: sumberRef.nama,
        kodeTujuan: tujuanRef.kode,
        namaTujuan: tujuanRef.nama,
        kodeLot: invLotSerial.kode,
      })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .innerJoin(sumberRef, sql`${sumberRef.id} = COALESCE(${invGerakanStok.idLokasiSumber}, ${invGerakanHeader.idLokasiSumber})`)
      .innerJoin(tujuanRef, sql`${tujuanRef.id} = COALESCE(${invGerakanStok.idLokasiTujuan}, ${invGerakanHeader.idLokasiTujuan})`)
      .leftJoin(invLotSerial, eq(invLotSerial.id, invGerakanStok.idInvLotSerial))
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(invGerakanStok.tanggalSelesai), asc(invGerakanStok.id)]))
      .limit(bounds.limit)
      .offset(bounds.offset);
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .where(where);
    return buildPage<TraceabilityRowView>(petakanTraceability(rows), totals?.total ?? 0, req);
  }

  /* ================================================================ */
  /* Nilai persediaan / backlog / reorder                             */
  /* ================================================================ */

  /** Nilai persediaan per GUDANG (query kelompok) — urut nilai terbesar. */
  async agregatNilaiPerGudang(exec: Db | Tx): Promise<NilaiPersediaanRowView[]> {
    const rows = await exec
      .select({
        kelompok: sql<string>`COALESCE(${invGudang.nama}, '(Tanpa Gudang)')`,
        jumlahSku: sql<number>`COUNT(DISTINCT ${invSaldoStok.idInvProduk})::int`,
        totalQty: sql<number>`COALESCE(SUM(${invSaldoStok.qtyOnHand}), 0)::int`,
        totalNilai: sql<number>`COALESCE(SUM(${invSaldoStok.nilaiPersediaan}), 0)::numeric`,
      })
      .from(invSaldoStok)
      .innerJoin(invLokasiStok, eq(invLokasiStok.id, invSaldoStok.idInvLokasiStok))
      .leftJoin(invGudang, eq(invGudang.id, invLokasiStok.idInvGudang))
      .where(and(isNull(invSaldoStok.deletedAt), isNull(invLokasiStok.deletedAt)))
      .groupBy(sql`COALESCE(${invGudang.nama}, '(Tanpa Gudang)')`)
      .orderBy(desc(sql`COALESCE(SUM(${invSaldoStok.nilaiPersediaan}), 0)`));
    return rows.map((r) => ({ ...r, jenisKelompok: "GUDANG" as const, totalNilai: Number(r.totalNilai) }));
  }

  /** Nilai persediaan per KATEGORI produk (query kelompok) — urut nilai terbesar. */
  async agregatNilaiPerKategori(exec: Db | Tx): Promise<NilaiPersediaanRowView[]> {
    const rows = await exec
      .select({
        kelompok: invKategoriProduk.nama,
        jumlahSku: sql<number>`COUNT(DISTINCT ${invSaldoStok.idInvProduk})::int`,
        totalQty: sql<number>`COALESCE(SUM(${invSaldoStok.qtyOnHand}), 0)::int`,
        totalNilai: sql<number>`COALESCE(SUM(${invSaldoStok.nilaiPersediaan}), 0)::numeric`,
      })
      .from(invSaldoStok)
      .innerJoin(invProduk, eq(invProduk.id, invSaldoStok.idInvProduk))
      .innerJoin(invKategoriProduk, eq(invKategoriProduk.id, invProduk.idInvKategoriProduk))
      .where(
        and(
          isNull(invSaldoStok.deletedAt),
          isNull(invProduk.deletedAt),
          isNull(invKategoriProduk.deletedAt),
        ),
      )
      .groupBy(invKategoriProduk.nama)
      .orderBy(desc(sql`COALESCE(SUM(${invSaldoStok.nilaiPersediaan}), 0)`));
    return rows.map((r) => ({ ...r, jenisKelompok: "KATEGORI" as const, totalNilai: Number(r.totalNilai) }));
  }

  /** Backlog picking — gerakan terbuka (bukan SELESAI/BATAL) per jenis×status. */
  async agregatBacklog(exec: Db | Tx): Promise<BacklogRowView[]> {
    const rows = await exec
      .select({
        jenis: invGerakanHeader.jenis,
        status: invGerakanHeader.status,
        jumlah: sql<number>`count(*)::int`,
        totalQty: sql<number>`COALESCE(SUM(${invGerakanStok.qtyDiminta} - ${invGerakanStok.qtySelesai}), 0)::int`,
      })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .where(
        and(
          isNull(invGerakanStok.deletedAt),
          sql`${invGerakanHeader.status} NOT IN ('SELESAI', 'BATAL')`,
        ),
      )
      .groupBy(invGerakanHeader.jenis, invGerakanHeader.status)
      .orderBy(asc(invGerakanHeader.jenis), asc(invGerakanHeader.status));
    return rows.map((r) => ({
      jenis: r.jenis,
      status: r.status,
      jumlah: r.jumlah,
      totalQty: r.totalQty,
    }));
  }

  /** Daftar reorder — produk reorder_aktif dengan saldo efektif < minimum. */
  async listReorder(exec: Db | Tx): Promise<ReorderRowView[]> {
    const rows = await exec
      .select({
        p: invProduk,
        onHand: sql<number>`COALESCE(SUM(${invSaldoStok.qtyOnHand}), 0)::int`,
        dipesan: sql<number>`COALESCE(SUM(${invSaldoStok.qtyDipesan}), 0)::int`,
      })
      .from(invProduk)
      .leftJoin(
        invSaldoStok,
        and(eq(invSaldoStok.idInvProduk, invProduk.id), isNull(invSaldoStok.deletedAt)),
      )
      .where(
        and(
          isNull(invProduk.deletedAt),
          eq(invProduk.reorderAktif, true),
          sql`${invProduk.stokMinimum} > 0`,
        ),
      )
      .groupBy(invProduk.id)
      .orderBy(asc(invProduk.kodeProduk));

    const data: ReorderRowView[] = [];
    for (const r of rows) {
      const saldoEfektif = r.onHand - r.dipesan;
      if (saldoEfektif >= r.p.stokMinimum) continue;
      data.push({
        idInvProduk: r.p.id,
        kodeProduk: r.p.kodeProduk,
        namaProduk: r.p.nama,
        stokMinimum: r.p.stokMinimum,
        stokMaksimum: r.p.stokMaksimum,
        saldoEfektif,
        qtySaran: hitungQtySaranReorder(r.p.stokMinimum, r.p.stokMaksimum, saldoEfektif),
        namaGudang: null, // A-03: kebijakan reorder di kartu produk (agregat lintas gudang)
        reorderAktif: r.p.reorderAktif,
      });
    }
    return data;
  }
}
