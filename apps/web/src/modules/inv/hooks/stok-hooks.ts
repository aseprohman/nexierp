"use client";

/** Hooks fitur STOK — recompute saldo (bangun ulang inv_saldo_stok). */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { formatNumber } from "@/lib/format";
import type { SaldoRecomputeView } from "@nexierp/schemas";
import { invalidateInv, SEGMENT_SALDO } from "@/modules/inv/hooks";
import { apiErrorMessage } from "@/modules/inv/errors";
import { invKeys } from "@/modules/inv/api";
import { fetchAtp, recomputeSaldo } from "@/modules/inv/api/stok-api";

/** Recompute saldo stok — bangun ulang inv_saldo_stok (opsi operasi). */
export function useRecomputeSaldo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: recomputeSaldo,
    onSuccess: () => {
      invalidateInv(qc, SEGMENT_SALDO);
    },
  });
}

/** ATP (available-to-promise) per produk — aktif bila ≥1 produk dipilih. */
export function useAtp(produkIds: number[]) {
  return useQuery({
    queryKey: invKeys.atp(produkIds),
    queryFn: () => fetchAtp(produkIds),
    enabled: produkIds.length > 0,
  });
}

/* ------------------------------------------------------------------ */
/* Hook aksi — wiring mutasi+toast+error pindah verbatim dari komponen  */
/* ------------------------------------------------------------------ */

/**
 * Aksi recompute saldo (eks RecomputeDialog saldo-page.tsx) — mutate +
 * toast sukses/gagal verbatim; hasil view dikembalikan (null bila gagal)
 * untuk pemakai UI (dialog ditutup dari hasil).
 */
export function useSaldoRecomputeAksi() {
  const recompute = useRecomputeSaldo();
  const jalankan = async (): Promise<SaldoRecomputeView | null> => {
    try {
      const d = await recompute.mutateAsync(undefined);
      toast.success(`Saldo dibangun ulang: ${formatNumber(d.barisDibangun)} baris dalam ${formatNumber(d.durasiMs)} ms`);
      return d;
    } catch (e) {
      toast.error(apiErrorMessage(e));
      return null;
    }
  };
  return { jalankan, isPending: recompute.isPending };
}
