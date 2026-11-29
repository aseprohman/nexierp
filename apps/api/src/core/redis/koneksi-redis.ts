/**
 * Pabrik koneksi ioredis untuk BullMQ — opsi TERKUNCI:
 *  - `maxRetriesPerRequest: null` — WAJIB untuk koneksi worker BullMQ
 *    (perintah blocking antrean tidak boleh gagal-cepat saat Redis
 *    reconnect); juga dipakai koneksi queue agar aman dipakai campur;
 *  - reconnect mengikuti default ioredis (retry exponential) — Redis mati =
 *    antrean berhenti SEMENTARA lalu pulih otomatis (keputusan pemilik
 *    2026-11-25: job berhenti sementara, kernel tetap hidup, log jelas).
 */
import { Redis } from "ioredis";

/** Buat koneksi ioredis siap-BullMQ dari URL (EnvService.redisUrl()). */
export function buatKoneksiRedis(url: string): Redis {
  return new Redis(url, { maxRetriesPerRequest: null });
}
