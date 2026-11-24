"use client";

/**
 * Hooks modul AI (AI-LLM) — barrel akar modul.
 *
 * - Hook DATA per fitur hidup di `hooks/<fitur>-hooks.ts` (useQuery +
 *   `useAiList`); hook AKSI (wiring mutasi + toast + pemetaan error +
 *   invalidasi) hidup di `hooks/<fitur>-aksi-hooks.ts` — keduanya di-re-ekspor
 *   di bawah supaya konsumen lama tetap jalan.
 * - Invalidasi selalu via segmen `aiKeys` akar modul — DILARANG query key
 *   paralel di fitur (duplikasi key = cache pecah & invalidasi bocor).
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import type { AiPage } from "@/modules/ai/api";

/** List paginasi server AI — data tidak flicker saat ganti halaman/filter. */
export function useAiList<T>(
  queryKey: readonly unknown[],
  fetcher: () => Promise<AiPage<T>>,
  extra?: { enabled?: boolean },
) {
  return useQuery({
    queryKey,
    queryFn: fetcher,
    placeholderData: keepPreviousData,
    enabled: extra?.enabled,
  });
}

/** Invalidasi granular segmen AI standar setelah mutasi. */
export function invalidateAi(
  qc: QueryClient,
  segments: readonly (readonly unknown[])[],
) {
  for (const s of segments) qc.invalidateQueries({ queryKey: [...s] });
}

/* ------------------------------------------------------------------ */
/* Barrel fitur                                                        */
/* ------------------------------------------------------------------ */

export * from "@/modules/ai/hooks/pemakaian-hooks";
export * from "@/modules/ai/hooks/pemakaian-aksi-hooks";
export * from "@/modules/ai/hooks/provider-hooks";
export * from "@/modules/ai/hooks/provider-aksi-hooks";
export * from "@/modules/ai/hooks/model-hooks";
export * from "@/modules/ai/hooks/model-aksi-hooks";
