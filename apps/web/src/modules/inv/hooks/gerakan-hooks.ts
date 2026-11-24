"use client";

/**
 * Hooks fitur GERAKAN STOK & dokumen mutasi — konfirmasi/batal/reservasi,
 * buat mutasi manual, generate mutasi dari GR PUR. Invalidasi granular:
 * gerakan/mutasi + picking terkait + SEGMENT_SALDO (saldo/laporan/dashboard).
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { bandingkanFefo, mutasiDokumenCreateSchema } from "@nexierp/schemas";
import type { z } from "zod";
import { invKeys } from "@/modules/inv/api";
import { fetchGrEligibleMutasi, fetchLotFefo, getMutasiDokumen } from "@/modules/inv/api/gerakan-api";

/** Bentuk form dokumen mutasi = INPUT schema mutasiDokumenCreateSchema. */
export type MutasiForm = z.input<typeof mutasiDokumenCreateSchema>;

/**
 * Daftar GR PUR eligible untuk "Generate Mutasi dari GR" — diambil hanya saat
 * dialog terbuka (staleTime default 0 → selalu segar; 1 GR = 1 mutasi, daftar
 * eligible berubah tiap generate/posting).
 */
export function useGrEligibleMutasi(extra?: { enabled?: boolean }) {
  return useQuery({
    queryKey: invKeys.mutasiGrEligible,
    queryFn: fetchGrEligibleMutasi,
    enabled: extra?.enabled,
  });
}

/** Detail dokumen mutasi (items + version) — mode ubah boundary fetch;
 *  id numeric ATAU token terenkripsi. */
export function useMutasiDokumenDetail(id: number | string | null, enabled: boolean) {
  return useQuery({
    queryKey: invKeys.mutasiDetail(id ?? null),
    queryFn: () => getMutasiDokumen(id as number | string),
    enabled: enabled && id != null,
  });
}

/** Lot AKTIF produk — urut FEFO (kedaluwarsa terdekat dulu, null terakhir). */
export function useLotFefo(idProduk: number | null | undefined) {
  return useQuery({
    queryKey: ["inv", "lot", "fefo", idProduk ?? 0],
    queryFn: () => fetchLotFefo(idProduk),
    enabled: Boolean(idProduk),
    placeholderData: keepPreviousData,
    select: (p) => [...p.rows].sort(bandingkanFefo),
  });
}
