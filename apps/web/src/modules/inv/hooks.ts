"use client";

/**
 * Hooks modul INVENTORY — barrel akar modul.
 *
 * - Implementasi per fitur hidup di `{fitur}/hooks.ts` (pembungkus
 *   react-query alur mutasi fitur). File ini menyimpan util bersama lintas
 *   fitur — `useInvList`, `invalidateInv`, `SEGMENT_SALDO` — dan opsi
 *   referensi lintas fitur (gudang/lokasi/unit), lalu me-re-ekspor seluruh
 *   hook fitur supaya konsumen lama tetap jalan.
 * - Mutasi beralur panjang (konfirmasi/batal gerakan, recompute saldo)
 *   hidup di folder fiturnya supaya invalidasi granular konsisten:
 *   list terkait + saldo ikut segar.
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import {
  fetchGudang,
  fetchLokasi,
  fetchUnit,
  type InvPage,
} from "@/modules/inv/api";

/** List paginasi server — data tidak flicker saat ganti halaman/filter. */
export function useInvList<T>(
  queryKey: readonly unknown[],
  fetcher: () => Promise<InvPage<T>>,
  extra?: { refetchInterval?: number },
) {
  return useQuery({
    queryKey,
    queryFn: fetcher,
    placeholderData: keepPreviousData,
    refetchInterval: extra?.refetchInterval,
  });
}

/** Invalidasi granular segmen INV standar setelah mutasi. */
export function invalidateInv(
  qc: QueryClient,
  segments: readonly (readonly unknown[])[],
) {
  for (const s of segments) qc.invalidateQueries({ queryKey: [...s] });
}

/** Segmen yang selalu ikut basi setelah perubahan data stok/operasi. */
export const SEGMENT_SALDO = [["inv", "saldo"]] as const;

/** Opsi gudang untuk filter/form — data referensi kecil (limit 200). */
export function useGudangOptions() {
  return useQuery({
    queryKey: ["inv", "gudang", "options"],
    queryFn: () => fetchGudang({ limit: 200, status: "AKTIF" }),
    staleTime: 5 * 60 * 1000,
    select: (p) => p.rows,
  });
}

/** Opsi lokasi stok untuk filter/form (bisa difilter jenis + gudang induk —
 * cascading form: combo lokasi mengikuti combo gudang). */
export function useLokasiOptions(jenis?: string, idGudang?: number | null) {
  return useQuery({
    queryKey: ["inv", "lokasi", "options", jenis ?? "all", idGudang ?? "all"],
    queryFn: () =>
      fetchLokasi({ limit: 200, status: "AKTIF", jenis, idGudang: idGudang ?? undefined }),
    staleTime: 5 * 60 * 1000,
    select: (p) => p.rows,
  });
}

/** Opsi unit ukur untuk combobox form (limit 200).
 *  `extra.enabled` — gate opsional agar fetch hanya saat pemakai (dialog) aktif. */
export function useUnitOptions(extra?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ["inv", "unit", "options"],
    queryFn: () => fetchUnit({ limit: 200, status: "AKTIF" }),
    staleTime: 5 * 60 * 1000,
    select: (p) => p.rows,
    enabled: extra?.enabled,
  });
}

/* ------------------------------------------------------------------ */
/* Barrel fitur                                                        */
/* ------------------------------------------------------------------ */

export * from "@/modules/inv/hooks/produk-hooks";
export * from "@/modules/inv/hooks/stok-hooks";
export * from "@/modules/inv/hooks/gerakan-hooks";
export * from "@/modules/inv/hooks/gerakan-aksi-hooks";
export * from "@/modules/inv/hooks/gerakan-mutasi-dokumen-aksi-hooks";
