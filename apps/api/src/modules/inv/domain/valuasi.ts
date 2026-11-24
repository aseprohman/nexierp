// Sumber asli: apps/api/src/modules/inv/shared/valuasi.ts (gelombang 1 refactor domain inv — file sumber dihapus pada gelombang belakangan).
/**
 * Valuasi persediaan — DOMAIN MURNI (tanpa import DB) sehingga unit-testable
 * (patch 04 — D-27/D-28, P0 #1).
 *
 * Metode valuasi diambil dari kategori produk (`inv_kategori_produk.metode_valuasi`):
 *  - STANDAR : perilaku lama tetap (harga_biaya / nilai dari payload) — tidak diubah;
 *  - AVCO    : rata-rata bergerak — inbound SELESAI menggeser rata-rata dan
 *              MENULIS BALIK `inv_produk.harga_biaya` (D-28); outbound SELESAI
 *              memakai harga_biaya terkini; TIDAK memakai tabel lapisan;
 *  - FIFO    : inbound SELESAI melahirkan lapisan `inv_lapisan_biaya`; outbound
 *              SELESAI mengonsumsi lapisan tertua dulu (FEFO biaya); lapisan
 *              kurang (data lama sebelum patch) → fallback harga_biaya — TIDAK
 *              menggagalkan konfirmasi, cukup dicatat audit.
 *
 * Semua fungsi murni & deterministik — pembulatan 4 desimal (numeric(18,4)).
 */

/** Satu lapisan biaya FIFO tersedia (sisa = qty_masuk − qty_terpakai). */
export interface LapisanFifo {
  id: number;
  /** Sisa qty yang masih bisa dikonsumsi (> 0). */
  sisa: number;
  /** Biaya persatuan lapisan. */
  biaya: number;
}

/** Satu pemakaian lapisan saat konsumsi keluar. */
export interface PemakaianLapisan {
  id: number;
  qty: number;
  biaya: number;
}

/** Hasil konsumsi FIFO utk satu gerakan keluar. */
export interface HasilKonsumsiFifo {
  /** Lapisan yang terpakai (urut lama → baru). */
  pemakaian: PemakaianLapisan[];
  /** Total qty yang ditutup lapisan. */
  qtyTerlayani: number;
  /** Qty yang tidak tertutup lapisan (data lama) → fallback harga_biaya. */
  fallbackQty: number;
}

/** Pembulatan uang/nilai 4 desimal (numeric(18,4)). */
export function putus4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

/**
 * Rata-rata bergerak AVCO (D-27/D-28):
 *   avgBaru = ((saldoQty × avgLama) + (qtyMasuk × biayaMasuk)) / (saldoQty + qtyMasuk)
 * avgLama = harga_biaya produk (?? biayaMasuk bila belum pernah ada).
 */
export function hitungRataRataBergerak(
  saldoQty: number,
  avgLama: number,
  qtyMasuk: number,
  biayaMasuk: number,
): number {
  const totalQty = saldoQty + qtyMasuk;
  if (totalQty <= 0) return putus4(biayaMasuk);
  if (saldoQty <= 0) return putus4(biayaMasuk);
  const totalNilai = saldoQty * avgLama + qtyMasuk * biayaMasuk;
  return putus4(totalNilai / totalQty);
}

/**
 * Konsumsi lapisan FIFO tertua dulu (D-27) — input HARUS sudah terurut
 * (tanggal_masuk, id) ASC; sisa tidak cukup → sisanya jatuh ke fallback
 * (dilaporkan, bukan error — data lama pra-patch tidak punya lapisan).
 */
export function konsumsiLapisanFifo(
  lapisan: readonly LapisanFifo[],
  qtyKeluar: number,
): HasilKonsumsiFifo {
  const pemakaian: PemakaianLapisan[] = [];
  let sisa = qtyKeluar;
  for (const l of lapisan) {
    if (sisa <= 0) break;
    const ambil = Math.min(l.sisa, sisa);
    if (ambil <= 0) continue;
    pemakaian.push({ id: l.id, qty: ambil, biaya: l.biaya });
    sisa -= ambil;
  }
  const qtyTerlayani = qtyKeluar - Math.max(0, sisa);
  return { pemakaian, qtyTerlayani, fallbackQty: Math.max(0, sisa) };
}

/**
 * Nilai persatuan hasil konsumsi FIFO = Σ(qty lapisan × biaya) + fallback
 * dibagi total qty selesai. Fallback memakai harga_biaya terkini produk.
 */
export function nilaiPersatuanFifo(
  hasil: Pick<HasilKonsumsiFifo, "pemakaian" | "fallbackQty">,
  qtySelesai: number,
  fallbackBiaya: number,
): number {
  if (qtySelesai <= 0) return 0;
  const nilaiLapisan = hasil.pemakaian.reduce((a, p) => a + p.qty * p.biaya, 0);
  const total = nilaiLapisan + hasil.fallbackQty * fallbackBiaya;
  return putus4(total / qtySelesai);
}
