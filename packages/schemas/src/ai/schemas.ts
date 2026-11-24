/**
 * Schema zod modul AI — SATU sumber validasi FE & BE (guard G4/G5/G6).
 *
 * Sumber: ddl/87 (varchar(N) → .max(N); enum → z.enum kosakata tipe.ts) +
 * kepemilikan persona/pengetahuan pindah dari paket wa (bentuk schema create/
 * update lama di sana dipertahankan persis — hanya kosakata status ganti ke
 * STATUS_AKTIF_AI). Partial UNIQUE hidup
 * divalidasi via API (bukan refine lokal).
 */
import { z } from "zod";

import {
  ENVIRONMENT_AI,
  HASIL_PANGGILAN_AI,
  STATUS_AKTIF_AI,
  STATUS_KONFIGURASI_AI,
} from "./tipe";

// ---------------------------------------------------------------------------
// PROVIDER LLM (vendor — OpenAI dll.; apiKey TERENKRIPSI app-layer)
// ---------------------------------------------------------------------------

export const providerAiCreateSchema = z.object({
  kode: z.string().trim().min(1, "Kode wajib.").max(50),
  nama: z.string().trim().min(1, "Nama wajib.").max(100),
  environment: z.enum(ENVIRONMENT_AI).default("PRODUKSI"),
  baseUrl: z.string().url("Base URL tidak sah.").max(300).nullish(),
  /** Disimpan TERENKRIPSI app-layer; view hanya boolean api_key_disimpan. */
  apiKey: z.string().trim().min(1, "API key wajib bila diisi.").max(300).nullish(),
  keterangan: z.string().trim().max(300).nullish(),
  status: z.enum(STATUS_KONFIGURASI_AI).default("DRAFT"),
});
export type ProviderAiCreate = z.infer<typeof providerAiCreateSchema>;

export const providerAiUpdateSchema = providerAiCreateSchema
  .partial()
  .extend({ version: z.number().int().min(1, "Version wajib.") });
export type ProviderAiUpdate = z.infer<typeof providerAiUpdateSchema>;

// ---------------------------------------------------------------------------
// MODEL LLM (budget DALAM UANG — bukan token)
// ---------------------------------------------------------------------------

export const modelAiCreateSchema = z.object({
  idAiProvider: z.number().int().min(1, "Provider wajib."),
  kode: z.string().trim().min(1, "Kode wajib.").max(100),
  nama: z.string().trim().min(1, "Nama wajib.").max(100),
  konteksWindow: z.number().int().min(1).nullish(),
  maxOutput: z.number().int().min(1).nullish(),
  /** DALAM UANG per bulan kalendar; NULL = tanpa batas — bukan token. */
  budgetBulanan: z.number().min(0).nullish(),
  mataUang: z.string().trim().min(1).max(50).default("USD"),
  status: z.enum(STATUS_AKTIF_AI).default("AKTIF"),
  keterangan: z.string().trim().max(300).nullish(),
});
export type ModelAiCreate = z.infer<typeof modelAiCreateSchema>;

export const modelAiUpdateSchema = modelAiCreateSchema
  .partial()
  .extend({ version: z.number().int().min(1, "Version wajib.") });
export type ModelAiUpdate = z.infer<typeof modelAiUpdateSchema>;

// ---------------------------------------------------------------------------
// HARGA model (ai_llm_harga — baris historis)
// ---------------------------------------------------------------------------

/**
 * INSERT baris harga baru; harga lama tidak pernah di-UPDATE (historis) —
 * perubahan harga = baris `mulaiBerlaku` baru (audit biaya tetap benar).
 */
export const hargaAiBuatSchema = z.object({
  idAiModel: z.number().int().min(1, "Model wajib."),
  mulaiBerlaku: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal wajib format YYYY-MM-DD."),
  hargaInput1m: z.number().min(0).default(0),
  hargaCache1m: z.number().min(0).default(0),
  hargaCacheTulis1m: z.number().min(0).default(0),
  hargaOutput1m: z.number().min(0).default(0),
  sumberHarga: z.string().trim().max(300).nullish(),
});
export type HargaAiBuat = z.infer<typeof hargaAiBuatSchema>;

// ---------------------------------------------------------------------------
// PEMAKAIAN — catat & panggil
// ---------------------------------------------------------------------------

/**
 * Catat pemakaian setelah 1 task LLM selesai; biaya dihitung server
 * (harga resmi × faktor CFG-AI-01); token TIDAK dikembalikan ke klien
 * (keputusan pemilik 2026-11-23).
 */
export const pemakaianAiCatatSchema = z.object({
  idAiModel: z.number().int().min(1, "Model wajib."),
  sumber: z.string().trim().min(1, "Sumber wajib.").max(50),
  entityIdSumber: z.string().max(255).nullish(),
  tokenInput: z.number().int().min(0).default(0),
  tokenCache: z.number().int().min(0).default(0),
  tokenCacheTulis: z.number().int().min(0).default(0),
  tokenOutput: z.number().int().min(0).default(0),
  durasiMs: z.number().int().min(0).nullish(),
  hasil: z.enum(HASIL_PANGGILAN_AI).default("BERHASIL"),
});
export type PemakaianAiCatat = z.infer<typeof pemakaianAiCatatSchema>;

/** Panggil LLM (task satu putaran) — system + maks 40 pesan user/assistant. */
export const pemakaianAiPanggilSchema = z.object({
  idAiModel: z.number().int().min(1, "Model wajib."),
  system: z.string().max(8000).nullish(),
  pesan: z
    .array(
      z.object({
        peran: z.enum(["user", "assistant"]),
        teks: z.string().min(1, "Teks pesan wajib.").max(32000),
      }),
    )
    .min(1, "Minimal satu pesan.")
    .max(40),
  maxTokens: z.number().int().min(1).max(16000).nullish(),
});
export type PemakaianAiPanggil = z.infer<typeof pemakaianAiPanggilSchema>;

/**
 * Uji koneksi PROVIDER + MODEL terpilih dari form pengaturan secret —
 * panggilan nyata kecil (prompt "ping", token keluar dibatasi server) yang
 * membuktikan kunci & model benar-benar merespons; pemakaian tercatat dengan
 * sumber UJI_KONEKSI. version = optimistic lock provider (opsional).
 */
export const ujiModelAiSchema = z.object({
  idAiModel: z.number().int().min(1, "Model wajib dipilih untuk uji koneksi."),
  version: z.number().int().min(1).optional(),
});
export type UjiModelAi = z.infer<typeof ujiModelAiSchema>;

// ---------------------------------------------------------------------------
// PERSONA chatbot (pindahan kepemilikan dari paket wa — ddl/87)
// ---------------------------------------------------------------------------

export const personaAiCreateSchema = z.object({
  nama: z.string().trim().min(1, "Nama wajib.").max(100),
  karakter: z.string().trim().max(10000).nullish(),
  gayaBahasa: z.string().trim().max(10000).nullish(),
  batasan: z.string().trim().max(10000).nullish(),
  bahasa: z.string().trim().min(1).max(50).default("id"),
  contohFewShot: z.string().trim().max(20000).nullish(),
  status: z.enum(STATUS_AKTIF_AI).default("AKTIF"),
});
export type PersonaAiCreate = z.infer<typeof personaAiCreateSchema>;

export const personaAiUpdateSchema = personaAiCreateSchema
  .partial()
  .extend({ version: z.number().int().min(1, "Version wajib.") });
export type PersonaAiUpdate = z.infer<typeof personaAiUpdateSchema>;

// ---------------------------------------------------------------------------
// PENGETAHUAN (pindahan kepemilikan dari paket wa — ddl/87)
// ---------------------------------------------------------------------------

export const pengetahuanAiCreateSchema = z.object({
  judul: z.string().trim().min(1, "Judul wajib.").max(200),
  isi: z.string().trim().min(1, "Isi wajib.").max(50000),
  kategori: z.string().trim().min(1).max(100).default("umum"),
  prioritas: z.number().int().min(0).max(9999).default(0),
  idCoreFiles: z.number().int().min(1).nullish(),
  status: z.enum(STATUS_AKTIF_AI).default("AKTIF"),
});
export type PengetahuanAiCreate = z.infer<typeof pengetahuanAiCreateSchema>;

export const pengetahuanAiUpdateSchema = pengetahuanAiCreateSchema
  .partial()
  .extend({ version: z.number().int().min(1, "Version wajib.") });
export type PengetahuanAiUpdate = z.infer<typeof pengetahuanAiUpdateSchema>;

/** Impor pengetahuan dari dokumen office (base64 — officeparser). */
export const pengetahuanAiImporSchema = z.object({
  fileName: z.string().trim().min(1, "Nama file wajib.").max(300),
  mimeType: z.string().trim().max(100).optional(),
  /** Base64 dokumen office — docx/xlsx/pptx/odt via officeparser. */
  dataBase64: z.string().min(1, "Isi berkas (base64) wajib."),
  kategori: z.string().trim().max(100).optional(),
  prioritas: z.number().int().min(0).default(0),
});
export type PengetahuanAiImpor = z.infer<typeof pengetahuanAiImporSchema>;

// ---------------------------------------------------------------------------
// UJI PERSONA — chat playground (keputusan pemilik 2026-11-24): pilih
// persona + model (provider wajib pernah lulus uji koneksi & model AKTIF —
// divalidasi BE) + thinking effort LOW|HIGH|MAX → respons LLM + token + biaya.
// ---------------------------------------------------------------------------

export const ujiPersonaAiSchema = z.object({
  idAiModel: z.number().int().min(1, "Model wajib dipilih."),
  /** LOW = jawab ringkas cepat; HIGH = telaah mendalam; MAX = telaah paling
   *  mendalam & menyeluruh + max_tokens 16000 (ruang berpikir terluas) —
   *  reasoning vendor bila didukung, else instruksi gaya di system prompt. */
  effort: z.enum(["LOW", "HIGH", "MAX"]).default("LOW"),
  pertanyaan: z.string().trim().min(1, "Pertanyaan wajib.").max(2000),
  /** Riwayat sesi playground (multi-turn, tertua dulu) — maks 20 giliran. */
  riwayat: z
    .array(
      z.object({
        peran: z.enum(["user", "asisten"]),
        teks: z.string().trim().min(1).max(4000),
      }),
    )
    .max(20)
    .default([]),
});
export type UjiPersonaAiInput = z.infer<typeof ujiPersonaAiSchema>;

/** Satu pemanggilan tool oleh model saat loop uji persona. */
export const toolJejakAiSchema = z.object({
  nama: z.string().min(1),
  argumen: z.record(z.unknown()),
  ok: z.boolean(),
  ringkasan: z.string().max(500),
});
export type ToolJejakAi = z.infer<typeof toolJejakAiSchema>;

/** Hasil uji persona — teks final + akuntansi token/biaya + jejak tools. */
export const ujiPersonaAiHasilSchema = z.object({
  teks: z.string(),
  biaya: z.number(),
  mataUang: z.string(),
  durasiMs: z.number().int(),
  modelKode: z.string(),
  tokenInput: z.number().int(),
  tokenOutput: z.number().int(),
  tools: z.array(toolJejakAiSchema).default([]),
});
export type UjiPersonaAiHasil = z.infer<typeof ujiPersonaAiHasilSchema>;
