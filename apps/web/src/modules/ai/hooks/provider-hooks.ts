"use client";

/**
 * Hooks DATA fitur PROVIDER AI — list server-paginated via `useAiList` +
 * opsi provider (form pemilih provider di fitur model). Key segmen `aiKeys`
 * satu sumber di akar modul.
 */
import { useQuery } from "@tanstack/react-query";

import { aiKeys } from "@/modules/ai/api";
import { useAiList } from "@/modules/ai/hooks";
import { fetchProvider, type ProviderListParams } from "@/modules/ai/api/provider-api";

/** List provider LLM (filter status konfigurasi + paging server). */
export function useProviderList(params: ProviderListParams) {
  return useAiList(aiKeys.provider(params), () => fetchProvider(params));
}

/** Item opsi provider untuk form model. */
export interface OpsiProviderAi {
  id: number;
  label: string;
}

/** Opsi provider (tanpa filter status — master kecil) — label `nama (kode)`. */
export function useOpsiProvider(enabled = true) {
  return useQuery({
    queryKey: aiKeys.opsiProvider,
    queryFn: async (): Promise<OpsiProviderAi[]> => {
      const page = await fetchProvider({ limit: 200, sort: "kode" });
      return page.rows.map((p) => ({ id: p.id, label: `${p.nama} (${p.kode})` }));
    },
    enabled,
  });
}
