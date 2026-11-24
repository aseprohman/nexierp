"use client";

/**
 * Hooks DATA fitur PEMAKAIAN AI (dashboard biaya) — list server-paginated
 * via `useAiList`, rekap bulanan, dan opsi model AKTIF (form uji panggilan).
 * Key segmen `aiKeys` satu sumber di akar modul.
 */
import { useQuery } from "@tanstack/react-query";

import { aiKeys } from "@/modules/ai/api";
import { useAiList } from "@/modules/ai/hooks";
import {
  fetchModel,
} from "@/modules/ai/api/model-api";
import {
  fetchPemakaian,
  fetchRekapPemakaian,
  type PemakaianListParams,
} from "@/modules/ai/api/pemakaian-api";

/** List ledger pemakaian (filter sumber/hasil + paging server). */
export function usePemakaianList(params: PemakaianListParams) {
  return useAiList(aiKeys.pemakaian(params), () => fetchPemakaian(params));
}

/** Rekap bulanan per model & per sumber — sumber KPI dashboard. */
export function useRekapPemakaian() {
  return useQuery({
    queryKey: aiKeys.pemakaianRekap,
    queryFn: fetchRekapPemakaian,
  });
}

/** Item opsi model AKTIF untuk pemilih model form panggilan. */
export interface OpsiModelAi {
  id: number;
  label: string;
}

/** Opsi model AKTIF (GET /ai/model?status=AKTIF&limit=200) — label `nama (providerKode)`. */
export function useOpsiModel(enabled = true) {
  return useQuery({
    queryKey: aiKeys.opsiModel,
    queryFn: async (): Promise<OpsiModelAi[]> => {
      const page = await fetchModel({ status: "AKTIF", limit: 200, sort: "nama" });
      return page.rows.map((m) => ({ id: m.id, label: `${m.nama} (${m.providerKode})` }));
    },
    enabled,
  });
}
