"use client";

/**
 * Hook AKSI fitur PROVIDER AI — simpan/hapus CRUD + form aksi +
 * `useUjiKoneksiProviderAksi` (POST /:id/uji; toast hasil LULUS/GAGAL).
 * Blokir hapus AI-013 PROVIDER_DIGUNAKAN datang dari server — toast pesan
 * berkode via `pesanDomainAi`. Invalidasi segmen provider + opsiProvider.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { providerAiCreateSchema } from "@nexierp/schemas";
import type {
  ProviderAiCreate,
  ProviderAiView,
  UjiModelAi,
  UjiModelHasilAiView,
} from "@nexierp/schemas";
import type { z } from "zod";

import { apiErrorMessage, applyApiIssues, isVersiBentrok, pesanDomainAi } from "@/modules/ai/errors";
import { invalidateAi } from "@/modules/ai/hooks";
import {
  createProvider,
  deleteProvider,
  ujiKoneksiProvider,
  ujiModelProvider,
  updateProvider,
} from "@/modules/ai/api/provider-api";

/** Segmen invalidasi fitur provider (+ opsi provider form model). */
const SEG_PROVIDER = [
  ["ai", "provider"],
  ["ai", "opsiProvider"],
] as const;

/** Bentuk form provider = INPUT schema paket `providerAiCreateSchema`. */
export type ProviderFormValues = z.input<typeof providerAiCreateSchema>;

/** Mutasi mentah simpan provider (buat ATAU ubah ber-version). */
export function useSimpanProvider() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      a: { id: number; version: number; input: ProviderAiCreate } | { id: null; input: ProviderAiCreate },
    ) =>
      a.id != null
        ? updateProvider(a.id, { ...a.input, version: a.version })
        : createProvider(a.input),
    onSuccess: () => invalidateAi(qc, SEG_PROVIDER),
  });
}

/** Mutasi mentah hapus provider ber-version (server AI-013 bila dipakai). */
export function useHapusProvider() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: number; version: number }) => deleteProvider(id, version),
    onSuccess: () => invalidateAi(qc, SEG_PROVIDER),
  });
}

/** Form aksi tambah/ubah provider — resolver schema paket; submit → bool. */
export function useProviderFormAksi(opts: {
  row?: ProviderAiView;
  onVersiBentrok?: () => void;
} = {}) {
  const editing = Boolean(opts.row);
  const form = useForm<ProviderFormValues, unknown, ProviderAiCreate>({
    resolver: zodResolver(providerAiCreateSchema),
    defaultValues: opts.row
      ? {
          kode: opts.row.kode,
          nama: opts.row.nama,
          environment: opts.row.environment,
          baseUrl: opts.row.baseUrl,
          // Kunci TIDAK pernah dikirim balik server — kosong = tidak mengubah.
          apiKey: null,
          keterangan: opts.row.keterangan,
          status: opts.row.status,
        }
      : {
          kode: "",
          nama: "",
          environment: "PRODUKSI",
          baseUrl: null,
          apiKey: null,
          keterangan: null,
          status: "DRAFT",
        },
  });

  const simpan = useSimpanProvider();
  const submit = async (v: ProviderAiCreate): Promise<boolean> => {
    try {
      await simpan.mutateAsync(
        opts.row
          ? { id: opts.row.id, version: opts.row.version, input: v }
          : { id: null, input: v },
      );
      toast.success(editing ? "Provider diperbarui" : "Provider dibuat (DRAFT — uji koneksi lalu aktifkan)");
      return true;
    } catch (e) {
      if (isVersiBentrok(e)) opts.onVersiBentrok?.();
      applyApiIssues(e, (f, err) => form.setError(f as keyof ProviderFormValues, err));
      toast.error(pesanDomainAi(e));
      return false;
    }
  };
  return { form, submit, isPending: simpan.isPending };
}

/** Aksi hapus provider (ConfirmDialog page) — 409 versi bentrok → banner;
 *  409 AI-013 masih punya model aktif → toast pesan berkode. */
export function useHapusProviderAksi(opts: { onVersiBentrok?: () => void } = {}) {
  const qc = useQueryClient();
  const hapusMut = useHapusProvider();
  const hapus = async (row: ProviderAiView): Promise<boolean> => {
    try {
      await hapusMut.mutateAsync({ id: row.id, version: row.version });
      toast.success("Provider dihapus");
      return true;
    } catch (e) {
      if (isVersiBentrok(e)) opts.onVersiBentrok?.();
      toast.error(pesanDomainAi(e));
      return false;
    }
  };
  return { hapus, isPending: hapusMut.isPending, reset: hapusMut.reset };
}

/**
 * Aksi uji koneksi provider (POST /:id/uji-koneksi) — toast hasil LULUS +
 * invalidasi list (status konfigurasi bisa naik DRAFT→DIUJI server-side);
 * GAGAL datang sebagai error AI-007 dari server (502/422).
 */
export function useUjiKoneksiProviderAksi() {
  const qc = useQueryClient();
  const mut = useMutation({
    mutationFn: (row: ProviderAiView) => ujiKoneksiProvider(row.id, row.version),
    onSuccess: () => invalidateAi(qc, [["ai", "provider"]]),
  });

  const uji = async (row: ProviderAiView): Promise<boolean> => {
    try {
      const hasil = await mut.mutateAsync(row);
      const rincian = hasil.detail ? ` — ${hasil.detail}` : "";
      if (hasil.hasil === "LULUS") toast.success(`Uji koneksi LULUS${rincian}`);
      else toast.error(`Uji koneksi GAGAL${rincian}`);
      return hasil.hasil === "LULUS";
    } catch (e) {
      toast.error(apiErrorMessage(e));
      return false;
    }
  };
  return { uji, isPending: mut.isPending };
}

/** Segmen invalidasi uji model — provider + ledger/rekap pemakaian (UJI_KONEKSI). */
const SEG_UJI_MODEL = [
  ["ai", "provider"],
  ["ai", "pemakaian"],
  ["ai", "pemakaianRekap"],
] as const;

/** Batas cuplikan detail hasil uji di toast (teks penuh tetap di dialog). */
const BATAS_CUPLIKAN_UJI = 140;

function cuplikanUji(detail: string): string {
  return detail.length > BATAS_CUPLIKAN_UJI ? `${detail.slice(0, BATAS_CUPLIKAN_UJI)}…` : detail;
}

/**
 * Aksi uji PROVIDER + MODEL terpilih dari form pengaturan secret (POST
 * /:id/uji-model, body `ujiModelAiSchema`) — sukses LULUS → toast "LULUS —
 * <detail cuplikan>" + biaya uji; GAGAL (200 hasil:"GAGAL") → toast error
 * berdetail; error domain AI-008 budget / AI-006 api key / AI-010 model
 * tidak aktif → pesan berkode via `pesanDomainAi`. Hasil DIKEMBALIKAN
 * (form menampilkan ringkasan dari NILAI BALIK, bukan callback).
 */
export function useUjiModelProviderAksi() {
  const qc = useQueryClient();
  const mut = useMutation({
    mutationFn: (a: { idProvider: number; body: UjiModelAi }) =>
      ujiModelProvider(a.idProvider, a.body),
    onSuccess: () => invalidateAi(qc, SEG_UJI_MODEL),
  });

  const uji = async (
    idProvider: number,
    body: UjiModelAi,
  ): Promise<UjiModelHasilAiView | null> => {
    try {
      const hasil = await mut.mutateAsync({ idProvider, body });
      const sumber = ` (${hasil.providerKode}/${hasil.modelKode})`;
      if (hasil.hasil === "LULUS") {
        const biaya =
          hasil.biaya != null ? ` — biaya uji ${hasil.biaya} ${hasil.mataUang ?? ""}` : "";
        toast.success(`LULUS — ${cuplikanUji(hasil.detail)}${biaya}${sumber}`);
      } else {
        toast.error(`GAGAL — ${cuplikanUji(hasil.detail)}${sumber}`);
      }
      return hasil;
    } catch (e) {
      // AI-008 budget lebih / AI-006 api key tidak ada / AI-010 model tidak
      // aktif → pesan berkode satu sumber dari `pesanDomainAi`.
      toast.error(pesanDomainAi(e));
      return null;
    }
  };
  return { uji, isPending: mut.isPending };
}
