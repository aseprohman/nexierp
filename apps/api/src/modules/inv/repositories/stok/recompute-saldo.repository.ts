/**
 * Recompute READMODEL `inv_saldo_stok` — SATU-SATUNYA tempat recompute modul
 * INV. SALINAN VERBATIM (gelombang 2 kelompok E) dari
 * `apps/api/src/modules/inv/shared/recompute-saldo.ts`: nama, signature,
 * rawSQL, dan komentar ISI di bawah identik dengan sumber — hanya header ini
 * yang diperbarui; bentuk FUNGSI EKSPOR dipertahankan (bukan class — dipakai
 * lintas modul: 4 pemakai internal inv + fnb 1 + pos 2 + kernel seed 1 akan
 * direpoint ke sini; sumber lama dihapus pada gelombang belakangan).
 *
 * SATU fungsi bersama yang dipakai seed (`core/database/seed/inv`) DAN
 * endpoint POST /inventory/stok/saldo/recompute (SaldoStokService).
 *
 * Aturan (kartu arsitektur §4 baris inv_saldo_stok — READMODEL D-09):
 *  - sumber kebenaran = `inv_gerakan_stok` berstatus SELESAI (soft-delete:
 *    hanya baris hidup `deleted_at IS NULL`);
 *  - jalur = TRUNCATE + rebuild (pengecualian soft-delete terdokumentasi —
 *    baris READMODEL dibangun ulang, bukan dihapus satu-satu);
 *  - arah stok per ARAH_GERAKAN (@nexierp/schemas inv/tipe): masuk/pindah/
 *    penyesuaian menambah di lokasi TUJUAN; keluar/pindah/penyesuaian
 *    mengurangi di lokasi SUMBER;
 *  - HANYA lokasi jenis INTERNAL yang menahan saldo — lokasi virtual
 *    (VENDOR/CUSTOMER/PRODUKSI/SCRAP, termasuk ADJ-VIRTUAL) adalah jembatan
 *    antar pihak; menahannya akan membuat `ck_inv_saldo_on_hand` (qty >= 0)
 *    gagal untuk lokasi tujuan gerakan minus;
 *  - qty_dipesan = reservasi ATP: gerakan keluar/pindah TERJADWAL/SEBAGIAN
 *    (hidup) menahan `qty_diminta - qty_selesai` di sumber internal
 *    (komentar DDL kolom qty_dipesan); MENUNGGU_STOK/DRAFT tidak
 *    (belum menjadi kerja terjadwal); patch 04 (D-29): gerakan
 *    TERRESERVASI ikut dipesan — stok terkunci utk picking;
 *  - qty_tersedia = on_hand - dipesan (dihitung recompute — komentar DDL);
 *  - nilai_persediaan = Σ nilai_persatuan × qty_selesai sisi masuk − sisi
 *    keluar (snapshot valuasi saat SELESAI, termasuk tambahan landed cost);
 *  - baris agregat qty 0 (lot terkonsumsi penuh) tidak dibangun;
 *  - CHECK `ck_inv_saldo_on_hand` menegakkan saldo >= 0 — gerakan minus yang
 *    melebihi saldo akan gagal keras di sini (invariant INV-BR03).
 *
 * Return: jumlah baris saldo yang dibangun. Semua dalam SATU statement SQL
 * (TRUNCATE + INSERT..SELECT transaksional) — aman dijalankan di dalam Tx
 * pemanggil (UnitOfWork.withTransaction maupun tx seed).
 */
import { sql, type SQL } from "drizzle-orm";

import type { Db, Tx } from "@/core/database/unit-of-work";

/** Recompute penuh inv_saldo_stok dari gerakan SELESAI — return baris dibangun. */
export async function recomputeSaldoStok(exec: Db | Tx): Promise<number> {
  const statements: SQL[] = [
    // 1) Kosongkan readmodel — satu-satunya TRUNCATE yang sah di modul INV.
    sql`TRUNCATE TABLE inv_saldo_stok`,
    // 2) Rebuild dari gerakan SELESAI (hanya baris hidup) ke lokasi INTERNAL.
    sql`
      INSERT INTO inv_saldo_stok (
        entity_id, id_inv_lokasi_stok, id_inv_produk, id_inv_lot_serial,
        qty_on_hand, qty_dipesan, qty_tersedia, nilai_persediaan,
        created_at, updated_at
      )
      WITH gerakan_selesai AS (
        SELECT COALESCE(g.id_lokasi_sumber, h.id_lokasi_sumber) AS id_lokasi_sumber,
               COALESCE(g.id_lokasi_tujuan, h.id_lokasi_tujuan) AS id_lokasi_tujuan,
               g.id_inv_produk, g.id_inv_lot_serial, g.qty_selesai,
               COALESCE(g.nilai_persatuan, 0) AS nilai_sat
        FROM inv_gerakan_stok g
        JOIN inv_gerakan_header h ON h.id = g.id_inv_gerakan_header
        WHERE h.status = 'SELESAI' AND g.deleted_at IS NULL AND h.deleted_at IS NULL
      ),
      gerakan_terbuka AS (
        SELECT COALESCE(g.id_lokasi_sumber, h.id_lokasi_sumber) AS id_lokasi_sumber,
               g.id_inv_produk, g.id_inv_lot_serial,
               (g.qty_diminta - g.qty_selesai) AS qty_dipesan
        FROM inv_gerakan_stok g
        JOIN inv_gerakan_header h ON h.id = g.id_inv_gerakan_header
        WHERE g.deleted_at IS NULL AND h.deleted_at IS NULL
          AND h.jenis IN ('PENGIRIMAN', 'TRANSFER_INTERNAL', 'SCRAP', 'PRODUKSI')
          AND (
            h.status IN ('TERJADWAL', 'SEBAGIAN')
            -- Patch 04 (D-29): reservasi picking mengunci stok — TERRESERVASI
            -- ikut dipesan (ATP konsisten: tersedia = on_hand − dipesan).
            OR h.reservasi = 'TERRESERVASI'
          )
      ),
      masuk AS (
        SELECT g.id_lokasi_tujuan AS lokasi, g.id_inv_produk, g.id_inv_lot_serial,
               g.qty_selesai AS qty, g.qty_selesai * g.nilai_sat AS nilai
        FROM gerakan_selesai g
        JOIN inv_lokasi_stok l ON l.id = g.id_lokasi_tujuan
        WHERE l.deleted_at IS NULL AND l.jenis = 'INTERNAL'
      ),
      keluar AS (
        SELECT g.id_lokasi_sumber AS lokasi, g.id_inv_produk, g.id_inv_lot_serial,
               -g.qty_selesai AS qty, -g.qty_selesai * g.nilai_sat AS nilai
        FROM gerakan_selesai g
        JOIN inv_lokasi_stok l ON l.id = g.id_lokasi_sumber
        WHERE l.deleted_at IS NULL AND l.jenis = 'INTERNAL'
      ),
      mutasi AS (
        SELECT lokasi, id_inv_produk, id_inv_lot_serial, qty, nilai FROM masuk
        UNION ALL
        SELECT lokasi, id_inv_produk, id_inv_lot_serial, qty, nilai FROM keluar
      ),
      saldo AS (
        SELECT lokasi, id_inv_produk, id_inv_lot_serial,
               SUM(qty) AS on_hand, SUM(nilai) AS nilai
        FROM mutasi
        GROUP BY 1, 2, 3
        HAVING SUM(qty) <> 0
      ),
      reservasi AS (
        SELECT t.id_lokasi_sumber AS lokasi, t.id_inv_produk, t.id_inv_lot_serial,
               SUM(t.qty_dipesan) AS dipesan
        FROM gerakan_terbuka t
        JOIN inv_lokasi_stok l ON l.id = t.id_lokasi_sumber
        WHERE l.deleted_at IS NULL AND l.jenis = 'INTERNAL'
        GROUP BY 1, 2, 3
      )
      SELECT
        gen_random_uuid(),
        s.lokasi,
        s.id_inv_produk,
        s.id_inv_lot_serial,
        s.on_hand,
        COALESCE(r.dipesan, 0),
        s.on_hand - COALESCE(r.dipesan, 0),
        s.nilai,
        now(),
        now()
      FROM saldo s
      LEFT JOIN reservasi r
        ON r.lokasi = s.lokasi
       AND r.id_inv_produk = s.id_inv_produk
       AND r.id_inv_lot_serial IS NOT DISTINCT FROM s.id_inv_lot_serial
    `,
  ];
  let baris = 0;
  for (const statement of statements) {
    const result = await exec.execute(statement);
    // INSERT..SELECT mengembalikan rowCount — TRUNCATE tidak.
    baris = result.rowCount ?? baris;
  }
  return baris;
}
