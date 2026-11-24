/**
 * API fitur PROVIDER AI — vendor LLM multi-vendor (OpenAI dll.); apiKey
 * disimpan TERENKRIPSI app-layer, view hanya boolean `apiKeyDisimpan`
 * (kunci TIDAK PERNAH dikirim ke klien). Jalur HTTP fitur; util wire & query
 * key satu sumber dari akar modul ai.
 * Kontrak endpoint: GET /ai/provider?status&page&limit&sort · POST ·
 * PATCH /:id · DELETE /:id {version} · POST /:id/uji {version?} →
 * {hasil: LULUS|GAGAL, pesan?, durasiMs?} (status konfigurasi naik DRAFT→DIUJI
 * server-side saat LULUS) · POST /:id/uji-model {idAiModel, version?} →
 * UjiModelHasilAiView — uji nyata kecil PROVIDER+MODEL dari form pengaturan
 * secret; GAGAL tetap 200 dengan hasil:"GAGAL", error fatal problem+json.
 */
import { apiData, apiRequest } from "@/lib/api-client";
import { apiDeleteBody, qs, toPage } from "@/modules/ai/api";
import type {
  ProviderAiCreate,
  ProviderAiUpdate,
  ProviderAiView,
  StatusKonfigurasiAi,
  UjiModelAi,
  UjiModelHasilAiView,
} from "@nexierp/schemas";

/** Param list provider — filter status konfigurasi + paging server. */
export interface ProviderListParams {
  status?: StatusKonfigurasiAi;
  page?: number;
  limit?: number;
  sort?: string;
  search?: string;
}

export function fetchProvider(params: ProviderListParams = {}) {
  return apiRequest<ProviderAiView[]>(`/ai/provider${qs({ ...params })}`).then(toPage);
}

export const createProvider = (body: ProviderAiCreate) =>
  apiData<ProviderAiView>("/ai/provider", {
    method: "POST",
    body: JSON.stringify(body),
  });

export const updateProvider = (id: number, body: ProviderAiUpdate) =>
  apiData<ProviderAiView>(`/ai/provider/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });

export const deleteProvider = (id: number, version: number) =>
  apiDeleteBody<{ berhasil: true }>(`/ai/provider/${id}`, { version });

/** Hasil uji koneksi vendor — bentuk respons aksi lokal (bukan view DB). */
export interface HasilUjiKoneksiAi {
  hasil: "LULUS" | "GAGAL";
  detail: string;
}

/** Uji koneksi ke vendor (POST /:id/uji-koneksi) — apiKey harus sudah tersimpan. */
export const ujiKoneksiProvider = (id: number, version?: number) =>
  apiData<HasilUjiKoneksiAi>(`/ai/provider/${id}/uji-koneksi`, {
    method: "POST",
    body: JSON.stringify(version === undefined ? {} : { version }),
  });

/**
 * Uji PROVIDER + MODEL terpilih (POST /:id/uji-model) — panggilan nyata kecil
 * ke vendor (prompt "ping"); pemakaian tercatat sumber UJI_KONEKSI. Body =
 * `ujiModelAiSchema` paket; GAGAL tetap 200 `hasil:"GAGAL"` (bukan throw).
 */
export const ujiModelProvider = (id: number, body: UjiModelAi) =>
  apiData<UjiModelHasilAiView>(`/ai/provider/${id}/uji-model`, {
    method: "POST",
    body: JSON.stringify(body),
  });
