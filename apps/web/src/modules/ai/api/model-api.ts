/**
 * API fitur MODEL AI (+ harga historis) — model LLM per provider; budget
 * DALAM UANG per bulan (bukan token). Jalur HTTP fitur; util wire & query
 * key satu sumber dari akar modul ai.
 * Kontrak endpoint: GET /ai/model?idAiProvider&status&page&limit&sort · POST ·
 * PATCH /:id · DELETE /:id {version} (AI-014 bila sudah dipakai — riwayat
 * biaya harus hidup) · GET /ai/model/harga?idAiModel= → HargaAiView[]
 * (historis) · POST /ai/model/harga {idAiModel, mulaiBerlaku, harga*,
 * sumberHarga?} — harga baru = baris baru, harga lama tidak pernah di-UPDATE.
 */
import { apiData, apiRequest } from "@/lib/api-client";
import { apiDeleteBody, qs, toPage } from "@/modules/ai/api";
import type {
  HargaAiBuat,
  HargaAiView,
  ModelAiCreate,
  ModelAiUpdate,
  ModelAiView,
  StatusAktifAi,
} from "@nexierp/schemas";

/** Param list model — filter provider/status + paging server. */
export interface ModelListParams {
  idAiProvider?: number;
  status?: StatusAktifAi;
  page?: number;
  limit?: number;
  sort?: string;
  search?: string;
}

export function fetchModel(params: ModelListParams = {}) {
  return apiRequest<ModelAiView[]>(`/ai/model${qs({ ...params })}`).then(toPage);
}

export const createModel = (body: ModelAiCreate) =>
  apiData<ModelAiView>("/ai/model", {
    method: "POST",
    body: JSON.stringify(body),
  });

export const updateModel = (id: number, body: ModelAiUpdate) =>
  apiData<ModelAiView>(`/ai/model/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });

export const deleteModel = (id: number, version: number) =>
  apiDeleteBody<{ berhasil: true }>(`/ai/model/${id}`, { version });

/** Daftar baris harga historis model (urut mulaiBerlaku menurun). */
export async function fetchHarga(idModel: number): Promise<HargaAiView[]> {
  const env = await apiRequest<HargaAiView[]>(`/ai/model/harga${qs({ idAiModel: idModel })}`);
  return Array.isArray(env.data) ? env.data : [];
}

/**
 * Tambah baris harga model (append-only) — perubahan harga SELALU baris
 * `mulaiBerlaku` baru; harga lama tidak pernah diubah (audit biaya tetap benar).
 */
export const buatHarga = (body: HargaAiBuat) =>
  apiData<HargaAiView>("/ai/model/harga", {
    method: "POST",
    body: JSON.stringify(body),
  });
