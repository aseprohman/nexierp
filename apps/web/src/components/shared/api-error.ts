/**
 * Helper error generik lintas modul (STD-10) — pesan problem+json `detail`
 * tampil apa adanya; 409 VERSI_BENTROK (optimistic locking, konvensi STD-07)
 * ditandai untuk banner "muat ulang data". Resolver kode domain spesifik
 * tetap hidup di modul masing-masing (`{modul}/errors.ts`).
 */
import { ApiError } from "@/lib/api-client";

/** Pesan ramah-user dari error apa pun — `detail` server tetap utuh. */
export function apiErrorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return "Terjadi kesalahan tak terduga.";
}

/** 409 optimistic locking — data berubah di server, refresh dulu. */
export function isVersiBentrok(e: unknown): boolean {
  return (
    e instanceof ApiError &&
    e.status === 409 &&
    (e.code === "VERSI_BENTROK" || /versi|bentrok/i.test(e.message))
  );
}
