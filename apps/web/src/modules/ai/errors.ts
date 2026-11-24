/**
 * Helper error modul AI (AI-LLM) — akar modul.
 *
 * - Resolver generik lintas fitur hidup di sini (pesan problem+json `detail`
 *   tampil apa adanya — STD-10; 409 AI-003 VERSI_BENTROK ditandai untuk
 *   banner "muat ulang data"; field issues 400 dipetakan ke form).
 * - Kode domain mengikuti KODE_ERROR_AI dari paket schemas — pesan berkode
 *   (AI-008 budget, AI-007 vendor, AI-009 harga, AI-013/AI-015 blokir hapus)
 *   satu sumber lewat `pesanDomainAi` + predikat `isBudgetLebih`/
 *   `isVendorGagal`; DILARANG fitur mendefinisikan ulang helper generik.
 */
import { ApiError } from "@/lib/api-client";
import { DESKRIPSI_KODE_ERROR_AI, KODE_ERROR_AI } from "@nexierp/schemas";

/* ------------------------------------------------------------------ */
/* Resolver generik lintas fitur                                       */
/* ------------------------------------------------------------------ */

/** Pesan ramah-user dari error apa pun — `detail` server tetap utuh. */
export function apiErrorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return "Terjadi kesalahan tak terduga.";
}

/** 409 optimistic locking (AI-003) — data berubah di server, refresh dulu. */
export function isVersiBentrok(e: unknown): boolean {
  return (
    e instanceof ApiError &&
    e.status === 409 &&
    (e.code === KODE_ERROR_AI.VERSI_BENTROK ||
      e.code === "VERSI_BENTROK" ||
      /versi|bentrok/i.test(e.message))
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
/* Predikat & pesan kode domain AI                                     */
/* ------------------------------------------------------------------ */

/** 422 AI-008 BUDGET_LEBIH — panggilan ditolak karena budget model jebol. */
export function isBudgetLebih(e: unknown): boolean {
  return (
    e instanceof ApiError &&
    e.status === 422 &&
    e.code === KODE_ERROR_AI.BUDGET_LEBIH
  );
}

/** AI-007 VENDOR_GAGAL — vendor LLM timeout/gagal merespons. */
export function isVendorGagal(e: unknown): boolean {
  return e instanceof ApiError && e.code === KODE_ERROR_AI.VENDOR_GAGAL;
}

/**
 * Pesan ramah dari kode domain AI — kode yang dikenal pakai deskripsi
 * katalog paket (AI-008 budget, AI-007 vendor, AI-009 harga belum ada,
 * AI-013 provider dipakai, AI-015 persona dipakai, AI-011/AI-012 impor
 * dokumen); selain itu `detail` problem+json tampil apa adanya.
 */
export function pesanDomainAi(e: unknown): string {
  if (e instanceof ApiError && e.code in DESKRIPSI_KODE_ERROR_AI) {
    return DESKRIPSI_KODE_ERROR_AI[e.code] ?? apiErrorMessage(e);
  }
  return apiErrorMessage(e);
}
