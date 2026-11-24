/**
 * Aturan bisnis MURNI modul AI — kalkulasi biaya, pemilihan harga berlaku,
 * guard budget, dan cuplikan jawaban uji model. Tanpa Nest/Drizzle/DB —
 * I/O (rows harga, waktu) jadi parameter (pola `shipment/domain/*-rules.ts`).
 *
 * Kalkulasi INTI (hitungBiayaPemakaianAi, pilihHargaBerlakuAi,
 * realisasiBudgetAi, pembulatan4) SATU SUMBER di `@nexierp/schemas`
 * ai/tipe.ts — dipakai FE & BE (guard G12); berkas ini HANYA pembungkus
 * keputusan sisi BE (sinyal error, cuplikan jawaban uji model).
 *
 * Catatan pemangkasan portofolio: konfigurasi impor pengetahuan
 * (EKSTENSI_PENGETAHUAN_AI, ekstensiDidukung, pembagiChunkKonfig,
 * kategoriDariNamaFile) dihapus bersama fitur pengetahuan.
 */
import {
  pilihHargaBerlakuAi,
  type BarisHargaAi,
} from "@nexierp/schemas";

export { pilihHargaBerlakuAi };

/* ------------------------------------------------------------------ */
/* Harga berlaku                                                       */
/* ------------------------------------------------------------------ */

/**
 * Resolusi baris harga utk satu pencatatan — `pilihHargaBerlakuAi` (baris
 * `mulaiBerlaku` terbesar yang ≤ tanggalIso) dan null = SINYAL ERROR: baris
 * baris harga milik pemanggil (repo), pemetaan null → 422 AI-009 dilakukan
 * service (BERHASIL wajib berharga; GAGAL boleh jatuh ke baris apa pun).
 * Generik — elemen kembali adalah elemen `rows` (field tambahan seperti
 * `idHarga` milik repo ikut terbawa).
 */
export function resolusiHargaUntukCatatan<T extends BarisHargaAi>(
  rows: readonly T[],
  tanggalIso: string,
): T | null {
  return pilihHargaBerlakuAi(rows, tanggalIso) as T | null;
}

/* ------------------------------------------------------------------ */
/* Budget                                                              */
/* ------------------------------------------------------------------ */

/**
 * Guard budget prapanggilan — TRUE = TERLAMPAUI (panggilan ditolak 422
 * AI-008): terpakai >= budget; budget null = tanpa batas → false.
 * Biaya panggilan baru belum terhitung (diketahui pasca-respons vendor) —
 * guard ini berbasis realisasi bulan berjalan SAJA (ddl/87 kartu ai_model).
 */
export function cekatBudget(terpakai: number, budget: number | null): boolean {
  if (budget == null) return false;
  return terpakai >= budget;
}

/* ------------------------------------------------------------------ */
/* Uji koneksi provider + model                                        */
/* ------------------------------------------------------------------ */

/** Batas panjang cuplikan jawaban vendor pada `detail` hasil uji model. */
export const MAKS_CUPLIKAN_UJI = 160;

/**
 * Cuplikan jawaban vendor untuk `detail` hasil uji model — trim + potong
 * `maks` karakter (elipsis "…" saat terpotong). Murni fungsi string.
 */
export function cuplikanTeks(teks: string, maks: number = MAKS_CUPLIKAN_UJI): string {
  const bersih = teks.trim();
  if (bersih.length <= maks) return bersih;
  return `${bersih.slice(0, Math.max(1, maks - 1))}…`;
}
