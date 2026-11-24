/**
 * Tipe & konstanta fitur PEMAKAIAN modul AI (jantung modul — ledger biaya
 * LLM append-only; biaya = harga resmi × faktor markup CFG-AI-01). Murni
 * tanpa Nest/Drizzle — hanya zod; schema TURUNAN eksplisit `@nexierp/schemas`.
 *
 * Kontrak:
 *  - GET /ai/pemakaian → filter idAiModel/sumber/hasil/waktuAwal/waktuAkir
 *    (sort default waktu DESC — ledger terbaru dulu);
 *  - POST /ai/pemakaian/catat → pemakaianAiCatatSchema (@nexierp/schemas);
 *  - POST /ai/pemakaian/panggil → pemakaianAiPanggilSchema (@nexierp/schemas);
 *  - sumber pemakaian: EKSPERIMEN (endpoint /panggil), UJI_KONEKSI (uji
 *    model provider — provider.service.ujiModel via LlmService), WA_CHATBOT
 *    (facade lintas-modul).
 */
import { z } from "zod";

import { HASIL_PANGGILAN_AI } from "@nexierp/schemas";

/* ------------------------------------------------------------------ */
/* Konstanta bisnis modul (aturan bentuk 9 — TIDAK di controller/service) */
/* ------------------------------------------------------------------ */

/** Fallback CFG-AI-01 — faktor markup biaya bila param config belum diisi. */
export const DEFAULT_FAKTOR_MARKUP = 3;

/** Fallback CFG-AI-02 — ambang alert realisasi budget (persen). */
export const DEFAULT_AMBANG_ALERT = 80;

/** Bentuk nilai CFG-AI-01 (core_module_configs value json). */
export interface FaktorMarkupCfg {
  faktorMarkup: number;
}

/** Bentuk nilai CFG-AI-02 (core_module_configs value json). */
export interface AmbangAlertCfg {
  ambangAlert: number;
}

/** Sumber pemakaian untuk panggilan via endpoint /panggil (eksperimen API). */
export const SUMBER_PANGGILAN_API = "EKSPERIMEN";

/**
 * Sumber pemakaian untuk uji koneksi PROVIDER + MODEL terpilih
 * (POST /ai/provider/:id/uji-model — panggilan nyata kecil; kosakata
 * SUMBER_PEMAKAIAN_AI di schemas).
 */
export const SUMBER_UJI_KONEKSI = "UJI_KONEKSI";

/**
 * Sumber pemakaian UJI PERSONA (playground chatbot — POST
 * /ai/persona/:id/uji; keputusan pemilik 2026-11-24; label UI di
 * SUMBER_PEMAKAIAN_AI schemas). Skema `catat` menerima string bebas max 50.
 */
export const SUMBER_UJI_PERSONA = "UJI_PERSONA";

/** Budget token konteks pengetahuan uji persona — CFG-WA-04 default 2000
 *  milik WA; uji persona sandbox AI memakai nilainya sendiri (tanpa config
 *  baru — keputusan sederhana: satu konstanta modul AI). */
export const DEFAULT_BUDGET_TOKEN_UJI_PERSONA = 2000;

/**
 * Batas token keluar effort MAX uji persona — ruang berpikir paling luas
 * untuk telaah paling mendalam (keputusan pemilik 2026-11-24); nilai =
 * plafon kontrak `pemakaianAiPanggilSchema.maxTokens`. HIGH & LOW TANPA
 * override — ikut default service (model.maxOutput ?? DEFAULT_MAX_TOKENS_VENDOR).
 */
export const MAX_TOKENS_EFFORT_MAX_UJI_PERSONA = 16000;

/**
 * Batas token keluar panggilan uji model — respons vendor MINIMAL (uji =
 * bukti koneksi, bukan kualitas jawaban; biaya kecil nyata tercatat).
 */
/** Token uji koneksi/model terpilih — 200 (keputusan pemilik): cukup untuk
 *  reasoning + jawaban singkat model reasoning (GLM-5.x); terlalu kecil
 *  (16) = reasoning_content habis sebelum content → AI-007 jawaban kosong. */
export const MAX_TOKENS_UJI_KONEKSI = 200;

/** Bentuk respons POST /ai/pemakaian/panggil — TANPA token (uang saja). */
export const pemakaianAiPanggilViewSchema = z.object({
  teks: z.string(),
  biaya: z.number(),
  mataUang: z.string(),
  durasiMs: z.number(),
  modelKode: z.string(),
});
export type PemakaianAiPanggilView = z.infer<typeof pemakaianAiPanggilViewSchema>;

/**
 * Default max_tokens vendor bila input & model.maxOutput sama-sama kosong —
 * Anthropic mewajibkan max_tokens eksplisit; OpenAI-compatible opsional.
 */
export const DEFAULT_MAX_TOKENS_VENDOR = 1024;

/** Format `mulai_berlaku` (date PG → string) untuk pemilihan harga berlaku. */
export const FORMAT_TANGGAL = "YYYY-MM-DD" as const;

/* ------------------------------------------------------------------ */
/* Filter list                                                         */
/* ------------------------------------------------------------------ */

const tanggalIso = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal wajib format YYYY-MM-DD.");
const idQuery = z.coerce.number().int().min(1, "Id wajib bilangan bulat >= 1.");

/** Filter GET /ai/pemakaian — nilai di luar bentuk → AI-002. */
export const pemakaianAiFilterSchema = z.object({
  idAiModel: idQuery.optional(),
  sumber: z.string().trim().max(50).optional(),
  hasil: z.enum(HASIL_PANGGILAN_AI).optional(),
  waktuAwal: tanggalIso.optional(),
  waktuAkir: tanggalIso.optional(),
});
export type PemakaianAiFilter = z.infer<typeof pemakaianAiFilterSchema>;
