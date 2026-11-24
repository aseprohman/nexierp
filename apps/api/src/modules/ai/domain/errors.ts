/**
 * Error berkode modul AI (AI LLM PROVIDER) — RFC 7807 problem+json via
 * DomainError. Katalog AI-001..015 SATU SUMBER di `@nexierp/schemas`
 * (ai/tipe.ts — dipakai FE & BE); berkas ini HANYA menyediakan builder
 * `err*` DomainError modul AI (pola `shipment/domain/errors.ts`).
 * DILARANG melempar DomainError tanpa kode dari katalog ini di dalam modul
 * AI, dan DILARANG re-deklarasi konstanta kode di sini.
 *
 * Semantik status (STD-10): UNIK/VERSI/DIGUNAKAN → 409;
 * TIDAK_DITEMUKAN → 404; PARAM → 400; PROVIDER_TIDAK_AKTIF/API_KEY/
 * BUDGET/HARGA/MODEL_TIDAK_AKTIF/DUK/DOK → 422; VENDOR → 502 (422 untuk
 * probe uji koneksi yang ditolak vendor — kesalahan konfigurasi klien).
 */
import { DomainError, type FieldIssue } from "@/core/common";
import { KODE_ERROR_AI } from "@nexierp/schemas";

/** Re-ekspor satu sumber (pola kosakata; tidak pernah re-deklarasi). */
export { KODE_ERROR_AI };

export type { KodeErrorAi } from "@nexierp/schemas";

/* ------------------------------------------------------------------ */
/* Builder error berkode — AI-001..015                                 */
/* ------------------------------------------------------------------ */

/** AI-001 — bentrok kunci unik hidup (kode provider/model, (model,tanggal) harga) → 409. */
export const errUnikBentrok = (detail: string): DomainError =>
  DomainError.conflict(detail, KODE_ERROR_AI.UNIK_BENTROK);

/** AI-002 — parameter request / filter query tidak sah (400). */
export const errParamTidakSah = (detail: string, issues?: FieldIssue[]): DomainError =>
  new DomainError({
    code: KODE_ERROR_AI.PARAM_TIDAK_SAH,
    status: 400,
    detail,
    errors: issues,
  });

/** AI-003 — If-Match / body `version` tidak cocok (STD-07) → 409. */
export const errVersiBentrok = (
  detail = "Versi dokumen berubah — muat ulang lalu ulangi (AI-003).",
): DomainError => DomainError.conflict(detail, KODE_ERROR_AI.VERSI_BENTROK);

/** AI-004 — baris tidak ditemukan / sudah dihapus (soft-delete disiplin) → 404. */
export const errTidakDitemukan = (detail: string): DomainError =>
  DomainError.notFound(detail, KODE_ERROR_AI.TIDAK_DITEMUKAN);

/** AI-005 — provider belum AKTIF (atau konfigurasinya belum siap dipakai) → 422. */
export const errProviderTidakAktif = (detail: string): DomainError =>
  DomainError.unprocessable(detail, KODE_ERROR_AI.PROVIDER_TIDAK_AKTIF);

/** AI-006 — API key belum tersimpan / tidak terbaca → 422. */
export const errApiKeyTidakAda = (detail: string): DomainError =>
  DomainError.unprocessable(detail, KODE_ERROR_AI.API_KEY_TIDAK_ADA);

/**
 * AI-007 — vendor LLM gagal (jaringan/timeout/HTTP non-2xx) → 502; untuk
 * hasil probe uji koneksi yang DITOLAK vendor (auth/base URL salah) → 422
 * (kesalahan konfigurasi yang bisa diperbaiki pengguna).
 */
export const errVendorGagal = (detail: string, status: 422 | 502 = 502): DomainError =>
  DomainError.of(KODE_ERROR_AI.VENDOR_GAGAL, status, detail);

/** AI-008 — budget bulanan model terlampaui — panggilan ditolak → 422. */
export const errBudgetLebih = (detail: string): DomainError =>
  DomainError.unprocessable(detail, KODE_ERROR_AI.BUDGET_LEBIH);

/** AI-009 — tidak ada baris harga berlaku utk tanggal berjalan → 422. */
export const errHargaTidakAda = (detail: string): DomainError =>
  DomainError.unprocessable(detail, KODE_ERROR_AI.HARGA_TIDAK_ADA);

/** AI-010 — model NONAKTIF — aktifkan dulu → 422. */
export const errModelTidakAktif = (detail: string): DomainError =>
  DomainError.unprocessable(detail, KODE_ERROR_AI.MODEL_TIDAK_AKTIF);

/** AI-011 — ekstensi dokumen impor tidak didukung → 422. */
export const errDukTidakDidukung = (detail: string): DomainError =>
  DomainError.unprocessable(detail, KODE_ERROR_AI.DUK_TIDAK_DIDUKUNG);

/** AI-012 — dokumen tidak berisi teks yang bisa diekstrak / ekstraksi gagal → 422. */
export const errDokKosong = (detail: string): DomainError =>
  DomainError.unprocessable(detail, KODE_ERROR_AI.DOK_KOSONG);

/** AI-013 — provider masih punya model hidup — hapus ditolak → 409. */
export const errProviderDigunakan = (detail: string): DomainError =>
  DomainError.conflict(detail, KODE_ERROR_AI.PROVIDER_DIGUNAKAN);

/** AI-014 — model sudah dipakai ai_pemakaian — hapus ditolak → 409. */
export const errModelDigunakan = (detail: string): DomainError =>
  DomainError.conflict(detail, KODE_ERROR_AI.MODEL_DIGUNAKAN);
