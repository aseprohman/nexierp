"use client";

/**
 * Hook AKSI fitur GERAKAN STOK — wiring mutasi + toast + error pindah
 * VERBATIM dari komponen (konfirmasi/batal gerakan,
 * reservasi/lepas reservasi). Entry manual dibuang — entry via dokumen mutasi. Pemecahan dari `gerakan-hooks.ts`; hook DATA
 * tetap di `gerakan-hooks.ts`, aksi dokumen mutasi di
 * `gerakan-mutasi-dokumen-aksi-hooks.ts`.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { GerakanBatal, GerakanKonfirmasi, GerakanStokView } from "@nexierp/schemas";
import { invalidateInv, SEGMENT_SALDO } from "@/modules/inv/hooks";
import { apiErrorMessage, isVersiBentrok } from "@/modules/inv/errors";
import { isLangkahBelumSelesai } from "@/modules/inv/errors/gerakan-errors";
import { batalGerakan, batalReservasiGerakan, konfirmasiGerakan, reservasiGerakan } from "@/modules/inv/api/gerakan-api";

/** Konfirmasi gerakan — qty selesai (+lot bila produk terlacak). */
export function useKonfirmasiGerakan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: number; body: GerakanKonfirmasi }) =>
      konfirmasiGerakan(v.id, v.body),
    onSuccess: () => {
      invalidateInv(qc, [
        ["inv", "gerakan"],
        ...SEGMENT_SALDO,
      ]);
    },
  });
}

/** Batal gerakan — alasan wajib (INV-BR05). */
export function useBatalGerakan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: number; body: GerakanBatal }) => batalGerakan(v.id, v.body),
    onSuccess: () => {
      invalidateInv(qc, [["inv", "gerakan"], ...SEGMENT_SALDO]);
    },
  });
}

/** Reservasi stok gerakan terbuka (409 SALDO_TIDAK_CUKUP bila kurang). */
export function useReservasiGerakan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: reservasiGerakan,
    onSuccess: () => {
      invalidateInv(qc, [["inv", "gerakan"], ["inv", "picking"], ...SEGMENT_SALDO]);
    },
  });
}

/** Lepas reservasi gerakan. */
export function useBatalReservasiGerakan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: batalReservasiGerakan,
    onSuccess: () => {
      invalidateInv(qc, [["inv", "gerakan"], ["inv", "picking"], ...SEGMENT_SALDO]);
    },
  });
}

/* ------------------------------------------------------------------ */
/* Hook aksi — wiring mutasi+toast+error pindah verbatim dari komponen  */
/* ------------------------------------------------------------------ */

/**
 * Aksi konfirmasi gerakan (eks KonfirmasiDialog gerakan-aksi.tsx) — mutate +
 * pemetaan 409 VERSI_BENTROK / INV-019 LANGKAH_BELUM_SELESAI + pesan error
 * verbatim; banner tetap state UI komponen via errorOpts. `submit`
 * mengembalikan null saat sukses (dialog ditutup dari HASIL) atau pesan error.
 */
export function useGerakanKonfirmasiAksi(
  errorOpts?: { onVersiBentrok?: () => void; onLangkahBelumSelesai?: () => void },
) {
  const konfirmasi = useKonfirmasiGerakan();

  const submit = async (v: { id: number; body: GerakanKonfirmasi }): Promise<string | null> => {
    try {
      await konfirmasi.mutateAsync(v);
      return null;
    } catch (e) {
      if (isVersiBentrok(e)) errorOpts?.onVersiBentrok?.();
      if (isLangkahBelumSelesai(e)) errorOpts?.onLangkahBelumSelesai?.();
      return apiErrorMessage(e);
    }
  };

  return { submit, isPending: konfirmasi.isPending };
}

/**
 * Aksi batal gerakan (eks BatalDialog gerakan-aksi.tsx) — alasan wajib
 * (INV-BR05) divalidasi komponen; 409 VERSI_BENTROK → banner via errorOpts.
 */
export function useGerakanBatalAksi(errorOpts?: { onVersiBentrok?: () => void }) {
  const batal = useBatalGerakan();

  const submit = async (v: { id: number; body: GerakanBatal }): Promise<string | null> => {
    try {
      await batal.mutateAsync(v);
      return null;
    } catch (e) {
      if (isVersiBentrok(e)) errorOpts?.onVersiBentrok?.();
      return apiErrorMessage(e);
    }
  };

  return { submit, isPending: batal.isPending };
}

/**
 * Aksi reservasi / lepas reservasi (eks GerakanPage gerakan-page.tsx) —
 * toast sukses & error verbatim; badge status menyegarkan sendiri dari list
 * yang di-invalidasi hook reservasi/batal-reservasi.
 */
export function useGerakanReservasiAksi() {
  const reservasi = useReservasiGerakan();
  const batalReservasi = useBatalReservasiGerakan();

  const toggleReservasi = (row: GerakanStokView) => {
    const sudah = row.reservasi === "TERRESERVASI";
    (sudah ? batalReservasi : reservasi).mutate(row.id, {
      onSuccess: () => {
        toast.success(
          sudah ? `Reservasi ${row.nomorDokumen} dilepas` : `Stok ${row.nomorDokumen} direservasi`,
        );
      },
      onError: (e: Error) => toast.error(apiErrorMessage(e)),
    });
  };

  return { toggleReservasi, isPending: reservasi.isPending || batalReservasi.isPending };
}
