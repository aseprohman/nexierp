/**
 * Adapter vendor LLM OpenAI-COMPATIBLE — plain class TANPA state (dibentuk
 * registry `shared/adapter.registry`; semua konteks per panggilan lewat
 * `LlmVendorContext`; TANPA DB — guard batas lapisan).
 *
 * FAKTA VENDOR (docs API resmi 2026-11-23 — terkunci di header ini):
 *  - Berlaku utk provider kode openai / deepseek / google / zai (seluruh
 *    model GLM via API OpenAI-compatible) + SEMUA kode lain (default
 *    registry — faktor peminjam protokol OpenAI: chat/completions + Bearer).
 *  - POST `{baseUrl}/chat/completions` — body `{model, messages[], max_tokens?}`;
 *    header `Authorization: Bearer <apiKey>`, `Content-Type: application/json`.
 *  - Thinking effort (uji persona MAX) — FORMAT PER VENDOR:
 *    - model GLM (Z.AI): `thinking: { type: "enabled"|"disabled" }` —
 *      `reasoning_effort` TIDAK ada di kontrak Z.AI (docs.z.ai Thinking
 *      Mode, 2026-11-24); GLM-5.3/5.3-Flash forced thinking.
 *    - vendor lain: `reasoning_effort: "low"|"high"` — dikirim HANYA bila
 *      pemanggil meminta (input.reasoningEffort); tanpa field = perilaku
 *      default vendor & aman utk vendor yang tak mengenalnya.
 *  - Respons: `choices[0].message.content` + `usage.*`.
 *
 * PEMETAAN TOKEN (usage → ledger ai_pemakaian):
 *  - `usage.prompt_tokens_details.cached_tokens` → tokenCache (cache BACA —
 *    harga diskon);
 *  - `tokenInput = prompt_tokens - cached_tokens` (harga penuh);
 *  - `usage.completion_tokens` → tokenOutput;
 *  - tokenCacheTulis = 0 — OpenAI-compat TANPA biaya tulis cache terpisah.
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

/* ------------------------------------------------------------------ */
/* Helper murni                                                        */
/* ------------------------------------------------------------------ */

/** unknown → string|null (trim, kosong = null). */
function teksOf(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s === "" ? null : s;
}

/** unknown → objek aman. */
function objOf(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** unknown → number aman (non-negatif; selainnya 0). */
function angkaOf(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0;
}

/* ------------------------------------------------------------------ */
/* Adapter                                                             */
/* ------------------------------------------------------------------ */

export class OpenAiCompatibleAdapter implements LlmAdapter {
  readonly kodeVendor = "openai-compatible";

  /**
   * Probe koneksi — GET `{baseUrl}/models` (timeout 15 dtk). TIDAK melempar:
   * hasil dibawa `LlmUjiHasil` (keputusan 422/502 milik service).
   */
  async ujiKoneksi(ctx: LlmVendorContext): Promise<LlmUjiHasil> {
    const mulai = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch(`${ctx.baseUrl.replace(/\/+$/, "")}/models`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${ctx.apiKey}`,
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
   * Satu panggilan chat completions (timeout 90 dtk AbortController —
   * reasoning HIGH/MAX + tools butuh jauh lebih lama; 30 dtk menyebabkan
   * AI-007 abort padahal vendor tetap memproses — kasus GLM 5.3 Flash
   * 2026-11-24).
   * Vendor gagal (HTTP non-2xx / body bukan JSON / jawaban kosong / timeout)
   * → DomainError AI-007 (502) dengan cuplikan pesan vendor.
   */
  async lengkapi(
    ctx: LlmVendorContext,
    input: LlmPermintaanVendor,
  ): Promise<LlmHasilVendor> {
    const mulai = Date.now();
    const maxTokens = input.maxTokens ?? ctx.maxTokens ?? undefined;
    const pesanApi = [
      ...(input.system ? [{ role: "system", content: input.system }] : []),
      ...input.pesan.map((p) => {
        if (p.peran === "tool") {
          return { role: "tool", tool_call_id: p.toolCallId ?? "", content: p.teks };
        }
        if (p.toolCalls?.length) {
          return {
            role: "assistant",
            content: p.teks || null,
            tool_calls: p.toolCalls.map((tc) => ({
              id: tc.id,
              type: "function",
              function: { name: tc.nama, arguments: tc.argumentsJson },
            })),
          };
        }
        return { role: p.peran, content: p.teks };
      }),
    ];

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90_000);
    let res: Response;
    try {
      res = await fetch(`${ctx.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ctx.apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          model: ctx.modelKode,
          messages: pesanApi,
          ...(maxTokens != null ? { max_tokens: maxTokens } : {}),
          // Thinking effort (uji persona — keputusan pemilik 2026-11-24):
          // dikirim HANYA bila pemanggil memberi `reasoningEffort`
          // (opsional) — vendor tanpa dukungan reasoning_effort yang
          // menolak field asing akan menjawab 4xx dari body ini; default
          // TANPA field = perilaku lama semua pemanggil tak berubah.
          // Thinking effort — FORMAT PER VENDOR (keputusan pemilik
          // 2026-11-24, verifikasi docs.z.ai Thinking Mode):
          //  - model GLM (Z.AI): `thinking: { type: "enabled"|"disabled" }` —
          //    reasoning_effort TIDAK ada di kontrak Z.AI (field asing tidak
          //    pernah dikirim); GLM-5.3/5.3-Flash forced thinking (disabled
          //    diabaikan vendor).
          //  - vendor lain (openai/deepseek/dst): `reasoning_effort` resmi.
          ...(input.reasoningEffort
            ? /glm/i.test(ctx.modelKode)
              ? { thinking: { type: input.reasoningEffort === "low" ? "disabled" : "enabled" } }
              : { reasoning_effort: input.reasoningEffort }
            : {}),
          // Tool calling (Z.AI/GLM + OpenAI-compatible): tool_choice resmi
          // hanya "auto" (docs.z.ai function-calling); args JSON string.
          ...(input.tools?.length
            ? {
                tools: input.tools.map((t) => ({
                  type: "function",
                  function: { name: t.nama, description: t.deskripsi, parameters: t.parameters },
                })),
                tool_choice: "auto",
              }
            : {}),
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

    const choices = Array.isArray(parsed.choices) ? parsed.choices.map(objOf) : [];
    const pesanPertama = objOf(choices[0]?.message);
    // TOOL CALLS (Z.AI/GLM + OpenAI-compatible): finish_reason "tool_calls",
    // content null = NORMAL — bawa daftar tool ke service untuk dieksekusi
    // (fakta vendor: arguments = JSON string; reasoning_content tetap muncul
    // pada model reasoning — diabaikan di sini, dikirim ulang utuh oleh
    // pemanggil multi-turn bila diperlukan).
    const toolCallsMentah = Array.isArray(pesanPertama.tool_calls)
      ? pesanPertama.tool_calls.map(objOf)
      : [];
    const toolCalls = toolCallsMentah
      .map((tc) => {
        const fn = objOf(tc.function);
        const nama = teksOf(fn.name);
        const id = teksOf(tc.id) ?? `call_${nama ?? "unknown"}`;
        if (!nama) return null;
        return { id, nama, argumentsJson: typeof fn.arguments === "string" ? fn.arguments : "{}" };
      })
      .filter((t): t is { id: string; nama: string; argumentsJson: string } => t !== null);
    // Fallback reasoning-model (GLM-5.x dst): sebagian vendor menaruh jawaban
    // di `reasoning_content` saat `content` kosong — diag AI-007 membawa
    // finish_reason + kunci yang ada agar salah kontrak terlihat.
    const teks =
      teksOf(pesanPertama.content) ??
      teksOf(pesanPertama.reasoning_content) ??
      teksOf(choices[0]?.text) ??
      "";
    if (!teks && toolCalls.length === 0) {
      const kunciMessage = Object.keys(pesanPertama).join(",") || "kosong";
      const finish = teksOf(choices[0]?.finish_reason) ?? "?";
      throw errVendorGagal(
        `Vendor LLM mengembalikan jawaban kosong (AI-007) — finish_reason=${finish}; kunci message=[${kunciMessage}]; body=${bodyText.slice(0, 180)}`,
      );
    }

    // PEMETAAN TOKEN — prompt_tokens_details.cached_tokens → cache BACA;
    // tokenInput dikurangi cache (harga penuh hanya atas bagian non-cache);
    // cache TULIS 0 (OpenAI-compat tanpa biaya tulis terpisah).
    const usage = objOf(parsed.usage);
    const tokenCache = angkaOf(objOf(usage.prompt_tokens_details).cached_tokens);
    const promptTokens = angkaOf(usage.prompt_tokens);
    const tokenInput = Math.max(0, promptTokens - tokenCache);
    const tokenOutput = angkaOf(usage.completion_tokens);

    return {
      teks,
      tokenInput,
      tokenCache,
      tokenCacheTulis: 0,
      tokenOutput,
      durasiMs: Date.now() - mulai,
      modelRespon: teksOf(parsed.model) ?? ctx.modelKode,
      ...(toolCalls.length > 0 ? { toolCalls } : {}),
    };
  }
}
