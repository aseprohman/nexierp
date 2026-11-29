/**
 * PickingRepository — SATU-SATUNYA pengguna schema Drizzle fitur PICKING
 * (patch 04 — A-02/D-25) modul INV: agregasi daftar kerja per
 * `nomor_dokumen` atas `inv_gerakan_stok` + `inv_gerakan_header` TERBUKA
 * (rawSQL CTE baris/agg — VERBATIM, tanpa konversi query-builder), master
 * `inv_jenis_operasi` (label langkah aktif D-26), UPDATE langkah header
 * (majukan tahap D-25). Picking TIDAK punya tabel sendiri (D-07/D-25).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama atau `this.db` untuk baca non-transaksi.
 * Nilai UPDATE (kolom bisnis — langkah/version/updatedAt) dibangun service;
 * repo terima set parsial. Mapper `toView` (agregat → PickingLangkahView,
 * kunci cermin views.ts) + whitelist sort query-side `SORT_KOLOM` ikut repo.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, eq, isNull, sql } from "drizzle-orm";

import { buildPage, PageRequest, type Page } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import {
  invGerakanHeader,
  invGerakanStok,
  invJenisOperasi,
} from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import {
  type JenisGerakan,
  type PickingLangkahView,
  type StatusGerakan,
} from "@nexierp/schemas";

/* ------------------------------------------------------------------ */
/* Tipe baris & input (dipakai service via type import)                */
/* ------------------------------------------------------------------ */

/** Baris mentah inv_gerakan_header (dokumen gerakan). */
export type PickingHeaderRow = typeof invGerakanHeader.$inferSelect;
/** Set update header picking (dibangun service — langkah/version/updatedAt). */
export type PickingHeaderUbahSet = Partial<typeof invGerakanHeader.$inferInsert>;

/** Baris agregat mentah hasil GROUP BY. */
export interface AgregatMentah {
  nomor_dokumen: string;
  jenis: string;
  kode_jenis_operasi: string | null;
  langkah: number;
  total_langkah: number;
  status_dominan: string;
  jumlah_baris: number;
  qty_diminta: number;
  qty_selesai: number;
  tanggal_jadwal: Date;
  reservasi: boolean;
}

/** Kolom sort whitelist — manual map (agregat = raw SQL). */
const SORT_KOLOM: Record<string, string> = {
  nomorDokumen: "nomor_dokumen",
  nomor_dokumen: "nomor_dokumen",
  tanggalJadwal: "tanggal_jadwal",
  tanggal_jadwal: "tanggal_jadwal",
};

@Injectable()
export class PickingRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* -------------------------------------------------------------- */
  /* Baca — daftar agregat per nomor_dokumen                         */
  /* -------------------------------------------------------------- */

  /**
   * Daftar picking — agregat GROUP BY nomor_dokumen pada gerakan TERBUKA
   * (bukan SELESAI/BATAL); filter jenis/gudang/search/onlyTahapBelumAkhir.
   */
  async list(exec: Db | Tx, query: unknown): Promise<Page<PickingLangkahView>> {
    const req = PageRequest.fromQuery(query);
    const jenis = req.filters["jenis"] || undefined;
    const idGudang = req.filters["idGudang"] ? Number(req.filters["idGudang"]) : undefined;
    const search = req.filters["search"] || undefined;
    const onlyBelumAkhir = ["1", "true"].includes(String(req.filters["onlyTahapBelumAkhir"] ?? ""));

    // Filter baris (WHERE) — gudang via EXISTS lokasi sumber/tujuan.
    const kondisi = [
      sql`g.deleted_at IS NULL AND h.deleted_at IS NULL`,
      sql`h.status NOT IN ('SELESAI', 'BATAL')`,
      jenis ? sql`h.jenis = ${jenis}` : sql`TRUE`,
      search ? sql`h.nomor_dokumen ILIKE ${`%${search}%`}` : sql`TRUE`,
      idGudang != null && Number.isInteger(idGudang)
        ? sql`EXISTS (
            SELECT 1 FROM inv_lokasi_stok l
            WHERE l.deleted_at IS NULL
              AND l.id_inv_gudang = ${idGudang}
              AND (l.id = COALESCE(g.id_lokasi_sumber, h.id_lokasi_sumber)
                OR l.id = COALESCE(g.id_lokasi_tujuan, h.id_lokasi_tujuan))
          )`
        : sql`TRUE`,
    ];

    const whereSql = sql.join(kondisi, sql` AND `);
    // HAVING bekerja di dalam CTE agg (kolom baris — tanpa alias g).
    const havingSql = onlyBelumAkhir
      ? sql`HAVING MAX(langkah) < MAX(total_langkah)`
      : sql``;
    const kolom = SORT_KOLOM[req.sort?.field ?? ""] ?? "tanggal_jadwal";
    const arah = req.sort?.dir === "desc" ? "DESC" : "ASC";
    const orderBySql = sql.raw(`ORDER BY ${kolom} ${arah}, nomor_dokumen ASC`);
    const limit = req.limit;
    const offset = req.offset;

    const result = await exec.execute(sql`
      WITH baris AS (
        SELECT h.nomor_dokumen, h.jenis, h.kode_jenis_operasi, h.langkah,
               h.total_langkah, h.status, g.qty_diminta, g.qty_selesai,
               h.tanggal_jadwal, h.reservasi
        FROM inv_gerakan_stok g
        JOIN inv_gerakan_header h ON h.id = g.id_inv_gerakan_header
        WHERE ${whereSql}
      ),
      agg AS (
        SELECT nomor_dokumen,
               MAX(jenis::text) AS jenis,
               MAX(kode_jenis_operasi) AS kode_jenis_operasi,
               MAX(langkah)::int AS langkah,
               MAX(total_langkah)::int AS total_langkah,
               mode() WITHIN GROUP (ORDER BY status::text) AS status_dominan,
               COUNT(*)::int AS jumlah_baris,
               SUM(qty_diminta)::int AS qty_diminta,
               SUM(qty_selesai)::int AS qty_selesai,
               MIN(tanggal_jadwal) AS tanggal_jadwal,
               BOOL_OR(reservasi = 'TERRESERVASI') AS reservasi
        FROM baris
        GROUP BY nomor_dokumen
        ${havingSql}
      )
      SELECT * FROM agg ${orderBySql} LIMIT ${limit} OFFSET ${offset}
    `);
    const [countResult] = (
      await exec.execute(sql`
        WITH baris AS (
          SELECT h.nomor_dokumen, h.langkah, h.total_langkah
          FROM inv_gerakan_stok g
          JOIN inv_gerakan_header h ON h.id = g.id_inv_gerakan_header
          WHERE ${whereSql}
        ),
        agg AS (
          SELECT nomor_dokumen, MAX(langkah) AS langkah, MAX(total_langkah) AS total_langkah
          FROM baris GROUP BY nomor_dokumen ${havingSql}
        )
        SELECT COUNT(*)::int AS total FROM agg
      `)
    ).rows as Array<{ total: number }>;

    const jenisOperasiMap = await this.muatJenisOperasi(exec);
    const data = (result.rows as unknown as AgregatMentah[]).map((r) =>
      this.toView(r, jenisOperasiMap),
    );
    return buildPage<PickingLangkahView>(data, countResult?.total ?? 0, req);
  }

  /** Detail picking — id semua baris gerakan satu nomor (urut id). */
  async cariIdGerakanByNomor(
    exec: Db | Tx,
    nomorDokumen: string,
  ): Promise<Array<{ id: number }>> {
    return exec
      .select({ id: invGerakanStok.id })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .where(
        and(
          eq(invGerakanHeader.nomorDokumen, nomorDokumen),
          isNull(invGerakanStok.deletedAt),
        ),
      )
      .orderBy(invGerakanStok.id);
  }

  /* -------------------------------------------------------------- */
  /* Majukan tahap (D-25) — guard baris + update header              */
  /* -------------------------------------------------------------- */

  /** Header dokumen hidup by nomor — null bila tidak ada. */
  async muatHeaderByNomor(exec: Db | Tx, nomorDokumen: string): Promise<PickingHeaderRow | null> {
    const [header] = await exec
      .select()
      .from(invGerakanHeader)
      .where(
        and(
          eq(invGerakanHeader.nomorDokumen, nomorDokumen),
          isNull(invGerakanHeader.deletedAt),
        ),
      )
      .limit(1);
    return header ?? null;
  }

  /** Id master jenis operasi hidup by kode — null bila tak dikenal (INV-020). */
  async muatIdJenisOperasi(exec: Db | Tx, kode: string): Promise<{ id: number } | null> {
    const [jenisOperasiRow] = await exec
      .select({ id: invJenisOperasi.id })
      .from(invJenisOperasi)
      .where(
        and(eq(invJenisOperasi.kode, kode), isNull(invJenisOperasi.deletedAt)),
      )
      .limit(1);
    return jenisOperasiRow ?? null;
  }

  /** Majukan tahap — UPDATE header by id (set dibangun service: langkah+1). */
  async updateHeaderById(exec: Db | Tx, id: number, set: PickingHeaderUbahSet): Promise<void> {
    await exec
      .update(invGerakanHeader)
      .set(set)
      .where(eq(invGerakanHeader.id, id));
  }

  /**
   * View agregat pasca-update — agregasi atas baris TERBUKA saja satu nomor
   * (konsisten daftar picking; rawSQL verbatim).
   */
  async agregatNomorTerbuka(
    exec: Db | Tx,
    nomorDokumen: string,
  ): Promise<AgregatMentah | undefined> {
    const result = await exec.execute(sql`
      SELECT nomor_dokumen,
             MAX(jenis::text) AS jenis,
             MAX(kode_jenis_operasi) AS kode_jenis_operasi,
             MAX(langkah)::int AS langkah,
             MAX(total_langkah)::int AS total_langkah,
             mode() WITHIN GROUP (ORDER BY status::text) AS status_dominan,
             COUNT(*)::int AS jumlah_baris,
             SUM(qty_diminta)::int AS qty_diminta,
             SUM(qty_selesai)::int AS qty_selesai,
             MIN(tanggal_jadwal) AS tanggal_jadwal,
             BOOL_OR(reservasi = 'TERRESERVASI') AS reservasi
      FROM inv_gerakan_stok
      WHERE nomor_dokumen = ${nomorDokumen} AND deleted_at IS NULL
        AND status NOT IN ('SELESAI', 'BATAL')
      GROUP BY nomor_dokumen
    `);
    return (result.rows as unknown as AgregatMentah[])[0];
  }

  /* -------------------------------------------------------------- */
  /* Internal — master jenis operasi & mapper                        */
  /* -------------------------------------------------------------- */

  /** Peta kode jenis operasi → { nama, label langkah } (tabel kecil, dimuat utuh). */
  async muatJenisOperasi(
    exec: Db | Tx,
  ): Promise<Map<string, { nama: string; langkah: string[] }>> {
    const rows = await exec
      .select({
        kode: invJenisOperasi.kode,
        nama: invJenisOperasi.nama,
        nama1: invJenisOperasi.namaLangkah1,
        nama2: invJenisOperasi.namaLangkah2,
        nama3: invJenisOperasi.namaLangkah3,
        jumlah: invJenisOperasi.jumlahLangkah,
      })
      .from(invJenisOperasi)
      .where(isNull(invJenisOperasi.deletedAt));
    const map = new Map<string, { nama: string; langkah: string[] }>();
    for (const r of rows) {
      map.set(r.kode, {
        nama: r.nama,
        langkah: [r.nama1, r.nama2, r.nama3]
          .filter((n): n is string => n != null)
          .slice(0, r.jumlah),
      });
    }
    return map;
  }

  /** Mapper agregat → PickingLangkahView (kunci cermin views.ts) — publik
   *  utk service pasca-update langkah (majukanLangkah). */
  toView(
    r: AgregatMentah,
    jenisOperasiMap: Map<string, { nama: string; langkah: string[] }>,
  ): PickingLangkahView {
    const jo = r.kode_jenis_operasi ? jenisOperasiMap.get(r.kode_jenis_operasi) : undefined;
    const namaLangkahAktif = jo?.langkah[r.langkah - 1] ?? `Tahap ${r.langkah}`;
    // Langkah berikutnya dari master jenis operasi; null = sudah langkah akhir.
    const namaLangkahBerikut =
      r.langkah < r.total_langkah
        ? (jo?.langkah[r.langkah] ?? `Tahap ${r.langkah + 1}`)
        : null;
    return {
      nomorDokumen: r.nomor_dokumen,
      kodeJenisOperasi: r.kode_jenis_operasi,
      namaJenisOperasi: jo?.nama ?? null,
      jenis: r.jenis as JenisGerakan,
      langkah: r.langkah,
      totalLangkah: r.total_langkah,
      namaLangkahAktif,
      namaLangkahBerikut,
      statusAgregat: r.status_dominan as StatusGerakan,
      jumlahBaris: r.jumlah_baris,
      qtyDiminta: r.qty_diminta,
      qtySelesai: r.qty_selesai,
      tanggalJadwal: new Date(r.tanggal_jadwal).toISOString(),
      reservasi: r.reservasi ? "TERRESERVASI" : "TIDAK",
    };
  }
}
