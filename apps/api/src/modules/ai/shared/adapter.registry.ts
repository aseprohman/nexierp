/**
 * Registry adapter vendor LLM modul AI (pola persis shp-adapter.registry) —
 * satu antarmuka `LlmAdapter` (kontrak types/adapter-types.ts), dipilih per
 * `kode` kolom ai_provider. Instance adapter TANPA state (semua konteks per
 * panggilan) — singleton registry aman dipakai lintas request.
 *
 * Pemetaan kode vendor (fakta API resmi 2026-11-23):
 *  - anthropic  → Messages API (`integration/adapters/anthropic.adapter`);
 *  - openai / deepseek / google / zai + SEMUA kode lain → OpenAI-compatible
 *    default (`integration/adapters/openai-compatible.adapter` — faktor
 *    peminjam OpenAI SDK-compatible: chat/completions + Bearer).
 *
 * SERVICE TIDAK BOLEH import `integration/` langsung (guard
 * periksa-batas-lapisan) — semuanya lewat facade di registry ini.
 */
import { AnthropicAdapter } from "@/modules/ai/integration/adapters/anthropic.adapter";
import { OpenAiCompatibleAdapter } from "@/modules/ai/integration/adapters/openai-compatible.adapter";
import { errParamTidakSah } from "@/modules/ai/domain/errors";
import { KODE_PROVIDER_ANTHROPIC } from "@/modules/ai/types/provider-types";
import type { LlmAdapter, LlmVendorContext } from "@/modules/ai/types/adapter-types";

export * from "@/modules/ai/types/adapter-types";

/** Adapter Anthropic Messages API (kode provider "anthropic"). */
const ADAPTER_ANTHROPIC = new AnthropicAdapter();

/** Adapter OpenAI-compatible default — openai/deepseek/google/zai + lainnya. */
const ADAPTER_OPENAI_COMPAT = new OpenAiCompatibleAdapter();

/**
 * Pilih adapter per kode provider — anthropic → Messages API, SEMUA kode
 * lain → OpenAI-compatible default. Kode kosong → 400 AI-002 (provider
 * tanpa kode mustahil — kolom NOT NULL; guard defensif).
 */
export function pilihAdapterAi(kodeProvider: string): LlmAdapter {
  const kunci = kodeProvider.trim().toLowerCase();
  if (!kunci) {
    throw errParamTidakSah("Kode provider kosong — tidak ada adapter yang cocok (AI-002).");
  }
  return kunci === KODE_PROVIDER_ANTHROPIC ? ADAPTER_ANTHROPIC : ADAPTER_OPENAI_COMPAT;
}

/** Bentuk konteks vendor dari baris provider/model + kunci terdekripsi. */
export function konteksVendorAi(params: {
  baseUrl: string;
  apiKey: string;
  modelKode: string;
  maxTokens?: number | null;
}): LlmVendorContext {
  return {
    baseUrl: params.baseUrl.replace(/\/+$/, ""),
    apiKey: params.apiKey,
    modelKode: params.modelKode,
    maxTokens: params.maxTokens ?? null,
  };
}
