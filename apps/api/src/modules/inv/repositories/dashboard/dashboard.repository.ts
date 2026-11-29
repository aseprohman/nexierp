/**
 * DashboardRepository — SATU-SATUNYA pengguna schema Drizzle fitur DASHBOARD
 * INVENTORY (INV-F14) modul INV: ringkasan KPI (total SKU aktif, nilai
 * persediaan, gerakan hari ini, gerakan terbuka, penyesuaian menunggu
 * approval, lot kedaluwarsa bersaldo, SKU di bawah minimum/reorder tertunda)
 * dan tren gerakan SELESAI per hari (masuk PENERIMAAN vs keluar
 * PENGIRIMAN/SCRAP/PRODUKSI). rawSQL agregat sql inline DI SALIN VERBATIM
 * dari dashboard/dashboard.service.ts — tanpa perubahan semantik.
 *
 * Semua angka dihitung dari sumber yang sama dengan laporan/recompute
 * (gerakan SELESAI + READMODEL saldo) — bisa dijelaskan dari seed. Mapping
 * inline query-side ikut repo sebagai fungsi modul-level (hitungBawahMinimum,
 * susunTrenHarian); rakitan DashboardRingkasanView akhir tetap di service.
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama atau `this.db` untuk baca non-transaksi.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, eq, gte, isNull, lte, sql } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import {
  invGerakanHeader,
  invGerakanStok,
  invLotSerial,
  invPenyesuaianStok,
  invProduk,
  invSaldoStok,
} from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type { DashboardTrenRowView } from "@nexierp/schemas";

/* ------------------------------------------------------------------ */
/* Tipe baris & hasil hitung (dipakai service via type import)         */
/* ------------------------------------------------------------------ */

/** Baris agregat per produk (saldo efektif vs minimum) — input hitungBawahMinimum. */
export type ProdukBawahMinRow = {
  id: number;
  minimum: number;
  reorderAktif: boolean;
  onHand: number;
  dipesan: number;
};

/** Hasil hitung SKU di bawah minimum + reorder tertunda. */
export type BawahMinHitung = { skuDiBawahMin: number; reorderTertunda: number };

/** Baris tren harian mentah (to_char tanggal + FILTER masuk/keluar) — input susunTrenHarian. */
export type TrenHarianRow = {
  tanggal: string;
  masuk: number;
  keluar: number;
  nilaiMasuk: string;
  nilaiKeluar: string;
};

/* ------------------------------------------------------------------ */
/* Mapper baris → view (query-side — fungsi modul-level)               */
/* ------------------------------------------------------------------ */

/**
 * SKU di bawah minimum / reorder tertunda — saldo efektif agregat per
 * produk — VERBATIM dari DashboardService.ringkasan.
 */
export function hitungBawahMinimum(rows: ProdukBawahMinRow[]): BawahMinHitung {
  let skuDiBawahMin = 0;
  let reorderTertunda = 0;
  for (const r of rows) {
    const efektif = r.onHand - r.dipesan;
    if (efektif < r.minimum) {
      skuDiBawahMin++;
      if (r.reorderAktif) reorderTertunda++;
    }
  }
  return { skuDiBawahMin, reorderTertunda };
}

/**
 * Lengkapi hari tanpa mutasi agar grafik kontinu (deterministik) — VERBATIM
 * dari DashboardService.tren.
 */
export function susunTrenHarian(
  rows: TrenHarianRow[],
  hari: number,
  awal: Date,
): DashboardTrenRowView[] {
  const byDate = new Map(rows.map((r) => [r.tanggal, r]));
  const data: DashboardTrenRowView[] = [];
  for (let i = 0; i < hari; i++) {
    const d = new Date(awal);
    d.setDate(d.getDate() + i);
    const kunci = d.toISOString().slice(0, 10);
    const r = byDate.get(kunci);
    data.push({
      tanggal: kunci,
      masuk: r?.masuk ?? 0,
      keluar: r?.keluar ?? 0,
      nilaiMasuk: Number(r?.nilaiMasuk ?? 0),
      nilaiKeluar: Number(r?.nilaiKeluar ?? 0),
    });
  }
  return data;
}

@Injectable()
export class DashboardRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Ringkasan KPI — agregat skalar                                   */
  /* ================================================================ */

  /** Total SKU + yang berstatus AKTIF. */
  async hitungSku(exec: Db | Tx): Promise<{ total: number; aktif: number } | undefined> {
    const [sku] = await exec
      .select({
        total: sql<number>`count(*)::int`,
        aktif: sql<number>`count(*) FILTER (WHERE ${invProduk.status} = 'AKTIF')::int`,
      })
      .from(invProduk)
      .where(isNull(invProduk.deletedAt));
    return sku;
  }

  /** Total nilai persediaan (READMODEL saldo). */
  async muatTotalNilaiPersediaan(exec: Db | Tx): Promise<{ total: number } | undefined> {
    const [nilai] = await exec
      .select({
        total: sql<number>`COALESCE(SUM(${invSaldoStok.nilaiPersediaan}), 0)::numeric`,
      })
      .from(invSaldoStok)
      .where(isNull(invSaldoStok.deletedAt));
    return nilai;
  }

  /** Gerakan dibuat sejak `awalHari` (00:00 hari ini — dihitung service). */
  async hitungGerakanSejak(exec: Db | Tx, awalHari: Date): Promise<{ n: number } | undefined> {
    const [gerakanHariIni] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invGerakanHeader)
      .where(
        and(isNull(invGerakanHeader.deletedAt), gte(invGerakanHeader.createdAt, awalHari)),
      );
    return gerakanHariIni;
  }

  /** Gerakan terbuka — status bukan SELESAI/BATAL. */
  async hitungGerakanTerbuka(exec: Db | Tx): Promise<{ n: number } | undefined> {
    const [terbuka] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invGerakanHeader)
      .where(
        and(
          isNull(invGerakanHeader.deletedAt),
          sql`${invGerakanHeader.status} NOT IN ('SELESAI', 'BATAL')`,
        ),
      );
    return terbuka;
  }

  /** Penyesuaian stok menunggu persetujuan (SoD approval). */
  async hitungPenyesuaianMenunggu(exec: Db | Tx): Promise<{ n: number } | undefined> {
    const [menunggu] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invPenyesuaianStok)
      .where(
        and(
          isNull(invPenyesuaianStok.deletedAt),
          eq(invPenyesuaianStok.status, "MENUNGGU_PERSETUJUAN"),
        ),
      );
    return menunggu;
  }

  /** Lot kedaluwarsa (tanggal < now()) yang MASIH menahan saldo (belum dimusnahkan) — rawSQL EXISTS verbatim. */
  async hitungLotKedaluwarsaBersaldo(exec: Db | Tx): Promise<{ n: number } | undefined> {
    const [lotKedaluwarsa] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invLotSerial)
      .where(
        and(
          isNull(invLotSerial.deletedAt),
          sql`${invLotSerial.tanggalKedaluwarsa} < now()`,
          // Masih menahan saldo (belum dimusnahkan).
          sql`EXISTS (SELECT 1 FROM inv_saldo_stok s WHERE s.id_inv_lot_serial = ${invLotSerial.id} AND s.qty_on_hand > 0 AND s.deleted_at IS NULL)`,
        ),
      );
    return lotKedaluwarsa;
  }

  /**
   * Agregat saldo efektif per produk (on-hand − dipesan vs stok_minimum) —
   * sumber hitungBawahMinimum.
   */
  async listProdukBawahMinimum(exec: Db | Tx): Promise<ProdukBawahMinRow[]> {
    return exec
      .select({
        id: invProduk.id,
        minimum: invProduk.stokMinimum,
        reorderAktif: invProduk.reorderAktif,
        onHand: sql<number>`COALESCE(SUM(${invSaldoStok.qtyOnHand}), 0)::int`,
        dipesan: sql<number>`COALESCE(SUM(${invSaldoStok.qtyDipesan}), 0)::int`,
      })
      .from(invProduk)
      .leftJoin(
        invSaldoStok,
        and(eq(invSaldoStok.idInvProduk, invProduk.id), isNull(invSaldoStok.deletedAt)),
      )
      .where(and(isNull(invProduk.deletedAt), sql`${invProduk.stokMinimum} > 0`))
      .groupBy(invProduk.id, invProduk.stokMinimum, invProduk.reorderAktif);
  }

  /* ================================================================ */
  /* Tren harian                                                      */
  /* ================================================================ */

  /**
   * Tren gerakan SELESAI per hari — masuk (PENERIMAAN) vs keluar
   * (PENGIRIMAN/SCRAP/PRODUKSI); `awal` = 00:00 hari pertama (dihitung
   * service dari jumlah hari); batas atas = now() saat query (verbatim).
   */
  async listTrenHarian(exec: Db | Tx, awal: Date): Promise<TrenHarianRow[]> {
    return exec
      .select({
        tanggal: sql<string>`to_char(${invGerakanStok.tanggalSelesai}::date, 'YYYY-MM-DD')`,
        masuk: sql<number>`count(*) FILTER (WHERE ${invGerakanHeader.jenis} = 'PENERIMAAN')::int`,
        keluar: sql<number>`count(*) FILTER (WHERE ${invGerakanHeader.jenis} IN ('PENGIRIMAN', 'SCRAP', 'PRODUKSI'))::int`,
        nilaiMasuk: sql<string>`COALESCE(SUM(COALESCE(${invGerakanStok.nilaiPersatuan}, 0) * ${invGerakanStok.qtySelesai}) FILTER (WHERE ${invGerakanHeader.jenis} = 'PENERIMAAN'), 0)::numeric`,
        nilaiKeluar: sql<string>`COALESCE(SUM(COALESCE(${invGerakanStok.nilaiPersatuan}, 0) * ${invGerakanStok.qtySelesai}) FILTER (WHERE ${invGerakanHeader.jenis} IN ('PENGIRIMAN', 'SCRAP', 'PRODUKSI')), 0)::numeric`,
      })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .where(
        and(
          isNull(invGerakanStok.deletedAt),
          eq(invGerakanHeader.status, "SELESAI"),
          gte(invGerakanStok.tanggalSelesai, awal),
          lte(invGerakanStok.tanggalSelesai, new Date()),
        ),
      )
      .groupBy(sql`${invGerakanStok.tanggalSelesai}::date`)
      .orderBy(sql`${invGerakanStok.tanggalSelesai}::date`);
  }
}
