// Sumber asli: apps/api/src/modules/inv/operasi/jadwal-hitung.service.ts (gelombang 1 refactor domain inv — fungsi batasJatuhTempo; file sumber dihapus pada gelombang belakangan).
import type { FrekuensiHitung } from "@nexierp/schemas";

// Di sumber, Frekuensi = JadwalRow["frekuensi"] (turunan schema Drizzle).
// Di domain dipakai padanan satu-satunya dari @nexierp/schemas — nilai union
// identik dengan pgEnum "enum_frekuensi_hitung".
type Frekuensi = FrekuensiHitung;

/**
 * Batas jatuh tempo — tanggal kemunculan terdekat (≤ sekarang) sesuai
 * frekuensi; jadwal due bila terakhir_dibuat_pada < batas:
 *  - HARIAN   : awal hari ini;
 *  - MINGGUAN : hari dow = hariEksekusi (0=Minggu..6=Sabtu) pada minggu berjalan;
 *  - BULANAN  : tanggal hariEksekusi bulan berjalan (mundur 1 bulan bila belum tercapai);
 *  - TRIWULAN : seperti BULANAN + minimal jeda 3 bulan dari terakhir generate.
 */
export function batasJatuhTempo(
  frekuensi: Frekuensi,
  hariEksekusi: number,
  sekarang: Date,
): Date {
  const batas = new Date(sekarang);
  batas.setHours(0, 0, 0, 0);
  if (frekuensi === "HARIAN") return batas;
  if (frekuensi === "MINGGUAN") {
    const dow = batas.getDay();
    const selisih = (dow - hariEksekusi + 7) % 7;
    batas.setDate(batas.getDate() - selisih);
    return batas;
  }
  // BULANAN / TRIWULAN — hariEksekusi = tanggal 1..28 bulan berjalan.
  batas.setDate(Math.min(Math.max(hariEksekusi, 1), 28));
  if (batas > sekarang) batas.setMonth(batas.getMonth() - 1);
  if (frekuensi === "TRIWULAN") {
    // Minimal jeda 3 bulan: mundurkan batas 2 bulan lagi bila terakhir
    // belum cukup tua (dibandingkan oleh pemanggil lewat terakhir_dibuat_pada).
    batas.setMonth(batas.getMonth() - 2);
  }
  return batas;
}
