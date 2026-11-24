/**
 * Adapter vendor LLM ANTHROPIC (Messages API) — plain class TANPA state
 * (dibentuk registry `shared/adapter.registry`; semua konteks per panggilan
 * lewat `LlmVendorContext`; TANPA DB — guard batas lapisan).
 *
 * FAKTA VENDOR (docs API resmi 2026-11-23 — terkunci di header ini):
 *  - POST `{baseUrl}/messages` — header `x-api-key: <apiKey>` +
 *    `anthropic-version: 2023-06-01` + `Content-Type: application/json`
 *    (BUKAN Authorization Bearer).
 *  - Body `{model, max_tokens (WAJIB di Anthropic — selalu dikirim; default
 *    dari input pemanggil), system?, messages[]}` — `system` field TERPISAH
 *    (bukan pesan role "system").
 *  - Respons: `content[].text` (gabung blok teks) + `usage.*` + `model`.
 *
 * PEMETAAN TOKEN (usage → ledger ai_pemakaian):
 *  - `usage.input_tokens` → tokenInput (harga penuh);
 *  - `usage.cache_read_input_tokens` → tokenCache (cache BACA — harga diskon);
 *  - `usage.cache_creation_input_tokens` → tokenCacheTulis (cache TULIS —
 *    Anthropic mematok biaya tulis terpisah, 1.25×);
 *  - `usage.output_tokens` → tokenOutput.
 *
 * Error vendor → DomainError AI-007 502 (bukan fetch error mentah); api_key
 * tidak pernah masuk detail/pesan error (pola BR01).
 */
import { errVendorGagal } from "@/modules/ai/domain/errors";
import type {
  LlmAdapter,
  LlmHasilVendor,
  LlmPermintaanVendor,
  LlmUjiHasil,
  LlmVendorContext,
} from "@/modules/ai/types/adapter-types";

/** Versi API Anthropic yang dikunci adapter (fakta docs resmi). */
const ANTHROPIC_VERSION = "2023-06-01";

/* ------------------------------------------------------------------ */
/* Helper murni                                                        */
/* ------------------------------------------------------------------ */

/** unknown → objek aman. */
function objOf(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** unknown → number aman (non-negatif; selainnya 0). */
function angkaOf(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0;
}

/** Gabung blok teks content[] (array blok {type:"text", text}). */
function gabungContent(parsed: Record<string, unknown>): string {
  const content = Array.isArray(parsed.content) ? parsed.content : [];
  const bagian = content
    .map(objOf)
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => (b.text as string).trim())
    .filter((t) => t.length > 0);
  return bagian.join("\n");
}

/* ------------------------------------------------------------------ */
/* Adapter                                                             */
/* ------------------------------------------------------------------ */

export class AnthropicAdapter implements LlmAdapter {
  readonly kodeVendor = "anthropic";

  /**
   * Probe koneksi — GET `{baseUrl}/models` (endpoint resmi Anthropic;
   * anthropic-version 2023-06-01). TIDAK melempar: hasil dibawa
   * `LlmUjiHasil` (keputusan 422/502 milik service).
   */
  async ujiKoneksi(ctx: LlmVendorContext): Promise<LlmUjiHasil> {
    const mulai = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch(`${ctx.baseUrl.replace(/\/+$/, "")}/models`, {
        method: "GET",
        headers: {
          "x-api-key": ctx.apiKey,
          "anthropic-version": ANTHROPIC_VERSION,
          Accept: "application/json",
        },
        signal: controller.signal,
      });
      const bodyText = (await res.text()).slice(0, 500);
      if (res.ok) {
        return {
          hasil: "LULUS",
          detail: `Vendor merespons ${res.status} (${Date.now() - mulai} ms).`,
          httpStatus: res.status,
          jaringan: false,
        };
      }
      return {
        hasil: "GAGAL",
        detail: `HTTP ${res.status}: ${bodyText || "tanpa body"}`,
        httpStatus: res.status,
        jaringan: false,
      };
    } catch (e) {
      const pesan = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      return {
        hasil: "GAGAL",
        detail: pesan.includes("abort")
          ? "Vendor tidak merespons (timeout 15 dtk)."
          : `Jaringan gagal: ${pesan.slice(0, 300)}`,
        httpStatus: null,
        jaringan: true,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Satu panggilan Messages API (timeout 30 dtk AbortController). Vendor
   * gagal (HTTP non-2xx / body bukan JSON / jawaban kosong / timeout) →
   * DomainError AI-007 (502) dengan cuplikan pesan vendor.
   */
  async lengkapi(
    ctx: LlmVendorContext,
    input: LlmPermintaanVendor,
  ): Promise<LlmHasilVendor> {
    const mulai = Date.now();
    // max_tokens WAJIB di Anthropic — default dari input pemanggil
    // (pemanggil mengisi model.maxOutput / konstanta default).
    const maxTokens = input.maxTokens ?? ctx.maxTokens;
    const pesanApi = input.pesan.map((p) => ({
      role: p.peran,
      content: p.teks,
    }));

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    let res: Response;
    try {
      res = await fetch(`${ctx.baseUrl.replace(/\/+$/, "")}/messages`, {
        method: "POST",
        headers: {
          "x-api-key": ctx.apiKey,
          "anthropic-version": ANTHROPIC_VERSION,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          model: ctx.modelKode,
          max_tokens: maxTokens,
          ...(input.system ? { system: input.system } : {}),
          messages: pesanApi,
        }),
        signal: controller.signal,
      });
    } catch (e) {
      const pesan = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      throw errVendorGagal(
        pesan.includes("abort")
          ? `Vendor LLM tidak merespons (timeout 30 dtk) — AI-007.`
          : `Jaringan ke vendor LLM gagal: ${pesan.slice(0, 200)} (AI-007).`,
      );
    } finally {
      clearTimeout(timer);
    }

    const bodyText = await res.text();
    if (!res.ok) {
      throw errVendorGagal(
        `Vendor LLM menolak permintaan (HTTP ${res.status}): ${bodyText.slice(0, 200) || "tanpa pesan"} — AI-007.`,
      );
    }
    let parsed: Record<string, unknown> = {};
    try {
      const p: unknown = JSON.parse(bodyText);
      if (p && typeof p === "object") parsed = p as Record<string, unknown>;
    } catch {
      throw errVendorGagal("Vendor LLM mengembalikan body bukan JSON (AI-007).");
    }
    const teks = gabungContent(parsed);
    if (!teks) {
      throw errVendorGagal("Vendor LLM mengembalikan jawaban kosong (AI-007).");
    }

    // PEMETAAN TOKEN — input penuh; cache read (diskon) & cache creation
    // (tulis, 1.25×) terpisah; output terpisah.
    const usage = objOf(parsed.usage);
    return {
      teks,
      tokenInput: angkaOf(usage.input_tokens),
      tokenCache: angkaOf(usage.cache_read_input_tokens),
      tokenCacheTulis: angkaOf(usage.cache_creation_input_tokens),
      tokenOutput: angkaOf(usage.output_tokens),
      durasiMs: Date.now() - mulai,
      modelRespon: typeof parsed.model === "string" && parsed.model ? parsed.model : ctx.modelKode,
    };
  }
}
