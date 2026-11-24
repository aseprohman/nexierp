/**
 * Error fitur GERAKAN STOK — kode domain tahapan picking & saldo.
 * Helper generik (apiErrorMessage, isVersiBentrok, isSodDilanggar, dsb.)
 * tetap di akar modul inv.
 */
import { ApiError } from "@/lib/api-client";
import { KODE_ERROR_INV } from "@nexierp/schemas";

/**
 * 409 INV-019 LANGKAH_BELUM_SELESAI — konfirmasi gerakan ditolak karena
 * picking dokumennya belum berada di langkah akhir (majukan tahap dulu).
 */
export function isLangkahBelumSelesai(e: unknown): boolean {
  return (
    e instanceof ApiError &&
    e.status === 409 &&
    (e.code === KODE_ERROR_INV.LANGKAH_BELUM_SELESAI ||
      e.code === "LANGKAH_BELUM_SELESAI")
  );
}

/** 409 INV-010 SALDO_TIDAK_CUKUP — reservasi/konfirmasi melebihi stok. */
export function isSaldoTidakCukup(e: unknown): boolean {
  return (
    e instanceof ApiError &&
    e.status === 409 &&
    (e.code === KODE_ERROR_INV.SALDO_TIDAK_CUKUP ||
      e.code === "SALDO_TIDAK_CUKUP")
  );
}
