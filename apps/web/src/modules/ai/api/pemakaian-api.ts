/**
 * API fitur PEMAKAIAN AI (dashboard biaya) — ledger pemakaian LLM append-only.
 * Jalur HTTP fitur; util wire & query key satu sumber dari akar modul ai.
 * Kontrak endpoint: GET /ai/pemakaian?sumber&hasil&page&limit&sort ·
 * GET /ai/pemakaian/rekap → RekapPemakaianAiView (KPI budget + ambang alert)
 * · POST /ai/pemakaian/panggil {idAiModel, system?, pesan[], maxTokens?} →
 * {teks, biaya, mataUang, durasiMs, modelKode}.
 * Keputusan pemilik 2026-11-23: view TIDAK membawa kolom token — UI hanya
 * menampilkan nilai uang (biayaDasar/biaya).
 */
import { apiData, apiRequest } from "@/lib/api-client";
import { qs, toPage } from "@/modules/ai/api";
import type { HasilPanggilanAi, PemakaianAiPanggil, PemakaianAiView, RekapPemakaianAiView } from "@nexierp/schemas";

/** Param list pemakaian — filter sumber/hasil + paging server. */
export interface PemakaianListParams {
  sumber?: string;
  hasil?: HasilPanggilanAi;
  page?: number;
  limit?: number;
  sort?: string;
  search?: string;
}

export function fetchPemakaian(params: PemakaianListParams = {}) {
  return apiRequest<PemakaianAiView[]>(`/ai/pemakaian${qs({ ...params })}`).then(toPage);
}

/** Rekap bulanan per model & per sumber — sumber KPI dashboard biaya. */
export const fetchRekapPemakaian = () =>
  apiData<RekapPemakaianAiView>("/ai/pemakaian/rekap");

/** Hasil satu panggilan LLM — TANPA kolom token (hanya uang + waktu). */
export interface HasilPanggilLlm {
  teks: string;
  biaya: number;
  mataUang: string;
  durasiMs: number | null;
  modelKode: string;
}

/** Uji panggilan satu putaran (task EKSPERIMEN) — biaya dihitung server. */
export const panggilLlm = (body: PemakaianAiPanggil) =>
  apiData<HasilPanggilLlm>("/ai/pemakaian/panggil", {
    method: "POST",
    body: JSON.stringify(body),
  });
