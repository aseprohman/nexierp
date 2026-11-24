/**
 * ASAL KIRIM web modul ECOM — util lintas-fitur (L2): hitung ongkir (F05),
 * booking kurir (F14), konversi SO (F08 — idGudangWeb lama di transisi).
 *
 * Keputusan pemilik 2026-11-19 (audit refactor-modul-audit): asal kirim =
 * GUDANG PEMENUHAN pesanan web (env `ECOM_ID_INV_GUDANG` — gudang yang sama
 * dengan konversi SO M14), bukan env JSON bebas `ECOM_ASAL_JSON` (DIHAPUS —
 * JSON-nya rapuh akibat pemakan-kutipan shell saat `source .env`: nilai tanpa
 * kutip → JSON.parse gagal → asal kosong → SHP-001 di /ecom/ongkir/hitung).
 * kodePos asal diturunkan dari rantai wilayah CORE gudang
 * (core_kelurahan.kode_pos) — bukan input manual.
 */
import { ENV_ECOM_ID_INV_GUDANG } from "@/modules/ecom/types/ecom-types";

/** Id gudang INV kirim web dari env (0/absen = belum dikonfigurasi). */
export function idGudangWeb(): number | null {
  const raw = Number(process.env[ENV_ECOM_ID_INV_GUDANG] ?? 0);
  return Number.isInteger(raw) && raw > 0 ? raw : null;
}
