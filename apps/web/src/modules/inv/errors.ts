/**
 * Helper error modul INV — barrel akar modul.
 *
 * - Resolver GENERIK lintas fitur hidup di sini (pesan problem+json `detail`
 *   tampil apa adanya — STD-10; 409 VERSI_BENTROK ditandai untuk banner
 *   "muat ulang data"; field issues 400 dipetakan ke form).
 * - Resolver kode domain per fitur hidup di `{fitur}/errors.ts` (saat ini
 *   gerakan: LANGKAH_BELUM_SELESAI & SALDO_TIDAK_CUKUP) dan di-re-ekspor di
 *   bawah. Kode domain mengikuti KODE_ERROR_INV dari paket schemas.
 */
import { ApiError } from "@/lib/api-client";
import { KODE_ERROR_INV } from "@nexierp/schemas";

/* ------------------------------------------------------------------ */
/* Resolver generik lintas fitur                                       */
/* ------------------------------------------------------------------ */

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
    (e.code === KODE_ERROR_INV.VERSI_BENTROK ||
      e.code === "VERSI_BENTROK" ||
      /versi|bentrok/i.test(e.message))
  );
}

/** Error SoD / approval (INV-004) — tampil jelas di dialog keputusan. */
export function isSodDilanggar(e: unknown): boolean {
  return (
    e instanceof ApiError &&
    (e.code === KODE_ERROR_INV.SOD_DILANGGAR || e.status === 403)
  );
}

/** Terapkan field issues (400) ke form react-hook-form. */
export function applyApiIssues(
  e: unknown,
  setError: (field: string, err: { message: string }) => void,
): boolean {
  if (!(e instanceof ApiError) || !e.issues?.length) return false;
  for (const issue of e.issues) setError(issue.field, { message: issue.message });
  return true;
}

/* ------------------------------------------------------------------ */
/* Barrel errors fitur                                                 */
/* ------------------------------------------------------------------ */

export * from "@/modules/inv/errors/gerakan-errors";
