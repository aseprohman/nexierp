/**
 * Kontrak adapter vendor LLM modul AI (pola pgw/shp-adapter.types — satu
 * antarmuka seragam; registry per kode provider di shared/adapter.registry).
 *
 * Prinsip adapter (fakta vendor 2026-11-23):
 *  - ADAPTER TANPA STATE — seluruh konteks (baseUrl, api_key terdekripsi,
 *    kode model vendor, maxTokens) dikirim per panggilan lewat
 *    `LlmVendorContext`; instance registry aman dipakai lintas request.
 *  - ADAPTER MELEMPAR DomainError AI-007 (502) langsung pada `lengkapi`
 *    untuk kegagalan jaringan/HTTP — pemetaan error vendor = milik adapter,
 *    fakta bentuk body vendor terkunci di sana (service cukup meneruskan
 *    atau membungkus pencatatan GAGAL); `ujiKoneksi` TIDAK melempar —
 *    hasil dibawa struktur `LlmUjiHasil` karena kegagalan probe = keluaran
 *    fitur uji koneksi.
 *  - ADAPTER TIDAK PERNAH MENCATAT SECRET — api_key tidak pernah masuk
 *    detail/hasil/pesan error (pola BR01).
 *  - Berlaku untuk provider kode openai/deepseek/google/zai (OpenAI-compat)
 *    dan anthropic (Messages API) — see adapters.
 */

/** Konteks vendor per panggilan — dari baris ai_provider + ai_model hidup. */
export interface LlmVendorContext {
  /** Base URL provider (mis. https://api.openai.com/v1) — TANPA slash akhir. */
  baseUrl: string;
  /** API key TERDEKRIPSI (KriptoService) — hanya di memori panggilan ini. */
  apiKey: string;
  /** Kode model API vendor (ai_model.kode — gpt-4o-mini, glm-4.6, …). */
  modelKode: string;
  /** Batas token keluar panggilan ini (null = biarkan default vendor). */
  maxTokens?: number | null;
}

/** Satu pesan chat — multi-turn tool calling (ddl kontrak vendor):
 *  - peran "tool" = hasil eksekusi tool (wajib toolCallId);
 *  - assistant dgn `toolCalls` = pesan permintaan tool vendor yang dikirim
 *    ulang utk multi-turn (fakta Z.AI/GLM: assistant + reasoning ikut). */
export interface LlmPesanVendor {
  peran: "user" | "assistant" | "tool";
  teks: string;
  toolCalls?: readonly LlmToolCallVendor[];
  toolCallId?: string;
}

/** Definisi tool untuk vendor tool-calling (function, JSON Schema params). */
export interface LlmToolDef {
  nama: string;
  deskripsi: string;
  /** JSON Schema parameter tool (objek type:"object" — kontrak vendor). */
  parameters: Record<string, unknown>;
}

/** Satu permintaan tool dari vendor (arguments = JSON STRING — validasi
 *  wajib sebelum eksekusi; fakta Z.AI/GLM + OpenAI-compatible). */
export interface LlmToolCallVendor {
  id: string;
  nama: string;
  argumentsJson: string;
}

/** Permintaan satu task LLM (satu putaran — tanpa streaming). */
export interface LlmPermintaanVendor {
  /** Instruksi persona/system — null bila tanpa. */
  system: string | null;
  /** Riwayat + pertanyaan terakhir (urut lama → baru). */
  pesan: readonly LlmPesanVendor[];
  /** Batas token keluar — override ctx.maxTokens bila terisi. */
  maxTokens?: number | null;
  /** Tool tersedia untuk vendor (tool_choice auto) — absen = tanpa tools. */
  tools?: readonly LlmToolDef[];
  /**
   * Thinking effort uji persona (LOW|HIGH) — OPSIONAL; hanya adapter
   * OpenAI-compatible yang memaketkannya ke body vendor (`reasoning_effort`),
   * adapter lain mengabaikan (instruksi gaya effort tetap lewat system
   * prompt — pemanggil menyusunnya; lihat PersonaUjiService).
   */
  reasoningEffort?: "low" | "high";
}

/**
 * Hasil ternormalisasi panggilan vendor — PEMETAAN TOKEN terkunci di
 * adapter masing-masing (OpenAI-compat: cached_tokens → tokenCache,
 * cache_tulis 0; Anthropic: cache_read_input_tokens → tokenCache,
 * cache_creation_input_tokens → tokenCacheTulis).
 */
export interface LlmHasilVendor {
  teks: string;
  tokenInput: number;
  tokenCache: number;
  tokenCacheTulis: number;
  tokenOutput: number;
  durasiMs: number;
  /** Nama model yang dikembalikan vendor (fallback kode model). */
  modelRespon: string;
  /** Permintaan tool vendor (finish_reason tool_calls) — null/absen bila
   *  jawaban langsung; teks kosong SAAT tool_calls adalah NORMAL. */
  toolCalls?: LlmToolCallVendor[];
}

/** Opsi tool-calling facade LlmService — FUNGSI tidak lewat kawat (bukan
 *  DTO HTTP): pemanggil (mis. WA chatbot) menyuplai definisi tool + callback
 *  eksekusi; loop multi-turn hidup di LlmService (maks ronde 4). */
export interface LlmToolEksekusi {
  /** Definisi tool untuk vendor (absen = tanpa tool calling). */
  tools?: readonly LlmToolDef[];
  /** Eksekusi satu tool call — args sudah JSON.parse; hasil di-JSON.stringify
   *  oleh LlmService utk role:"tool". Error = hasil string error ke LLM. */
  eksekusiTool?: (nama: string, args: Record<string, unknown>) => Promise<unknown>;
}

/** Hasil uji koneksi (probe GET {baseUrl}/models, timeout 15 dtk). */
export interface LlmUjiHasil {
  /** LULUS = vendor 2xx; GAGAL = lainnya (detail memuat cuplikan pesan). */
  hasil: "LULUS" | "GAGAL";
  /** Cuplikan pesan vendor / penyebab jaringan — tanpa secret. */
  detail: string;
  /** HTTP status vendor; null = tidak pernah sampai (jaringan/timeout). */
  httpStatus: number | null;
  /** true = kegagalan jaringan/timeout (→ 502); false = HTTP non-2xx (→ 422). */
  jaringan: boolean;
}

/** Antarmuka seragam adapter vendor LLM. */
export interface LlmAdapter {
  readonly kodeVendor: string;
  /** Probe koneksi — GET {baseUrl}/models (timeout 15 dtk; tanpa throw). */
  ujiKoneksi(ctx: LlmVendorContext): Promise<LlmUjiHasil>;
  /** Satu panggilan chat completions — vendor gagal → throw AI-007 (502). */
  lengkapi(ctx: LlmVendorContext, input: LlmPermintaanVendor): Promise<LlmHasilVendor>;
}
