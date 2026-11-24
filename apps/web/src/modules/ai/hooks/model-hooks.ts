"use client";

/**
 * Hooks DATA fitur MODEL AI — list model server-paginated + daftar harga
 * historis per model (panel harga). Key segmen `aiKeys` satu sumber.
 */
import { useQuery } from "@tanstack/react-query";

import { aiKeys } from "@/modules/ai/api";
import { useAiList } from "@/modules/ai/hooks";
import { fetchHarga, fetchModel, type ModelListParams } from "@/modules/ai/api/model-api";

/** List model LLM (filter provider/status + paging server; `enabled` untuk lazy — mis. dropdown uji model form provider). */
export function useModelList(params: ModelListParams, enabled = true) {
  return useAiList(aiKeys.model(params), () => fetchModel(params), { enabled });
}

/** Baris harga historis model terpilih — aktif hanya saat panel terbuka. */
export function useHargaList(idModel: number | null, enabled = true) {
  return useQuery({
    queryKey: aiKeys.harga(idModel),
    queryFn: () => fetchHarga(idModel as number),
    enabled: enabled && idModel != null,
  });
}
