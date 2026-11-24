"use client";

/**
 * Hook AKSI fitur PEMAKAIAN AI — uji panggilan LLM satu putaran (POST
 * /ai/pemakaian/panggil). Wiring toast + pemetaan error AI-008 BUDGET_LEBIH /
 * AI-007 VENDOR_GAGAL / AI-009 HARGA_TIDAK_ADA via `pesanDomainAi` hidup DI
 * SINI; invalidasi segmen [["ai","pemakaian"],["ai","pemakaianRekap"]].
 * Hasil panggilan DIKEMBALIKAN (dialog menampilkan jawaban + biaya dari
 * hasil — kontrak hasil, bukan callback).
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { pemakaianAiPanggilSchema } from "@nexierp/schemas";
import type { PemakaianAiPanggil } from "@nexierp/schemas";
import type { z } from "zod";

import { applyApiIssues, pesanDomainAi } from "@/modules/ai/errors";
import { invalidateAi } from "@/modules/ai/hooks";
import { panggilLlm, type HasilPanggilLlm } from "@/modules/ai/api/pemakaian-api";

/** Segmen invalidasi fitur pemakaian (ledger + rekap KPI). */
const SEG_PEMAKAIAN = [
  ["ai", "pemakaian"],
  ["ai", "pemakaianRekap"],
] as const;

/** Bentuk form panggilan = INPUT schema paket `pemakaianAiPanggilSchema`. */
export type PemakaianPanggilFormValues = z.input<typeof pemakaianAiPanggilSchema>;

/**
 * Form aksi uji panggilan LLM — resolver schema paket; `submit(v)` → hasil
 * panggilan (jawaban + biaya) atau null bila gagal. Dialog menutup/menampilkan
 * hasil dari NILAI BALIK, bukan callback mutasi.
 */
export function usePanggilLlmAksi() {
  const qc = useQueryClient();
  const form = useForm<PemakaianPanggilFormValues, unknown, PemakaianAiPanggil>({
    resolver: zodResolver(pemakaianAiPanggilSchema),
    defaultValues: {
      // 0 = belum dipilih — schema paket menolak saat submit (pesan ramah).
      idAiModel: 0,
      system: null,
      pesan: [{ peran: "user", teks: "" }],
      maxTokens: null,
    },
  });

  const mut = useMutation({
    mutationFn: panggilLlm,
    onSuccess: () => invalidateAi(qc, SEG_PEMAKAIAN),
  });

  const submit = async (v: PemakaianAiPanggil): Promise<HasilPanggilLlm | null> => {
    try {
      const hasil = await mut.mutateAsync(v);
      toast.success(`Panggilan selesai — biaya ${hasil.biaya} ${hasil.mataUang}`);
      return hasil;
    } catch (e) {
      // AI-008 budget lebih / AI-007 vendor gagal / AI-009 harga belum ada —
      // pesan berkode satu sumber dari `pesanDomainAi`.
      applyApiIssues(e, (f, err) => form.setError(f as keyof PemakaianPanggilFormValues, err));
      toast.error(pesanDomainAi(e));
      return null;
    }
  };
  return { form, submit, isPending: mut.isPending };
}
