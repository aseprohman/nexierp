/**
 * Tipe & override fitur PROVIDER modul AI (aturan bentuk 9: konstanta &
 * turunan schema sisi-only lahir di types/, bukan level modul
 * controller/service/repository). Murni tanpa Nest/Drizzle — hanya zod.
 *
 * SEMUA schema di sini TURUNAN eksplisit schema dasar `@nexierp/schemas`
 * (`.pick()` — guard G8; dilarang mirror hand-made). Kontrak:
 *  - DELETE /ai/provider/:id → body {version} saja (STD-07);
 *  - POST /ai/provider/:id/uji-koneksi → body opsional {version} — probe
 *    GET {baseUrl}/models via adapter; DRAFT lulus → DIUJI.
 *  - GET /ai/provider → filter `status` (STATUS_KONFIGURASI_AI).
 */
import { z } from "zod";

import {
  KODE_ERROR_AI,
  providerAiUpdateSchema,
  STATUS_KONFIGURASI_AI,
} from "@nexierp/schemas";

/** Body DELETE /ai/provider/:id — hapus lunak ber-version (STD-07). */
export const providerAiHapusSchema = providerAiUpdateSchema.pick({ version: true });
export type ProviderAiHapus = z.infer<typeof providerAiHapusSchema>;

/** Body POST /ai/provider/:id/uji-koneksi — version OPSIONAL (probe baca). */
export const providerAiUjiSchema = z.object({
  version: z.number().int().min(1, "Version wajib >= 1.").optional(),
});
export type ProviderAiUji = z.infer<typeof providerAiUjiSchema>;

/**
 * Kode error yang DILAPORKAN (bukan dilempar) sebagai hasil
 * `{hasil:"GAGAL"}` uji model (`POST /:id/uji-model` — uji = diagnostik):
 * AI-006 (kunci), AI-007 (vendor), AI-008 (budget), AI-009 (harga),
 * AI-010 (model nonaktif). Kode lain (404/409/AI-002/AI-005 pre-check
 * service) tetap fatal problem+json.
 */
export const KODE_GAGAL_UJI_MODEL: ReadonlySet<string> = new Set([
  KODE_ERROR_AI.API_KEY_TIDAK_ADA,
  KODE_ERROR_AI.VENDOR_GAGAL,
  KODE_ERROR_AI.BUDGET_LEBIH,
  KODE_ERROR_AI.HARGA_TIDAK_ADA,
  KODE_ERROR_AI.MODEL_TIDAK_AKTIF,
]);

/** Filter GET /ai/provider (`?filter[status]=`) — nilai di luar kosakata → AI-002. */
export const providerAiFilterSchema = z.object({
  status: z.enum(STATUS_KONFIGURASI_AI).optional(),
});
export type ProviderAiFilter = z.infer<typeof providerAiFilterSchema>;

/** Kode provider yang DIJAMIN adapter resmi (fakta vendor — lainnya tetap
 *  dilayani adapter OpenAI-compatible bawaan; lihat shared/adapter.registry). */
export const KODE_PROVIDER_ANTHROPIC = "anthropic";
