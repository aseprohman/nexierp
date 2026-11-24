"use client";

/**
 * Hook AKSI fitur MODEL AI (+ harga historis) — simpan/hapus CRUD model,
 * tambah baris harga (append-only; harga lama tidak pernah di-UPDATE), dan
 * form aksi masing-masing. Blokir hapus AI-014 MODEL_DIGUNAKAN datang dari
 * server — toast pesan berkode via `pesanDomainAi`. Invalidasi segmen model
 * (+ opsiModel — label pemilih form panggilan); key harga nested di bawah
 * prefix `["ai","model"]` ikut tervalidasi.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { hargaAiBuatSchema, modelAiCreateSchema } from "@nexierp/schemas";
import type { HargaAiBuat, ModelAiCreate, ModelAiView, StatusAktifAi } from "@nexierp/schemas";
import type { z } from "zod";

import { apiErrorMessage, applyApiIssues, isVersiBentrok, pesanDomainAi } from "@/modules/ai/errors";
import { invalidateAi } from "@/modules/ai/hooks";
import {
  buatHarga,
  createModel,
  deleteModel,
  updateModel,
} from "@/modules/ai/api/model-api";

/** Segmen invalidasi fitur model (+ opsiModel & harga nested). */
const SEG_MODEL = [
  ["ai", "model"],
  ["ai", "opsiModel"],
] as const;

/** Bentuk form model = INPUT schema paket `modelAiCreateSchema`. */
export type ModelFormValues = z.input<typeof modelAiCreateSchema>;

/** Mutasi mentah simpan model (buat ATAU ubah ber-version). */
export function useSimpanModel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      a: { id: number; version: number; input: ModelAiCreate } | { id: null; input: ModelAiCreate },
    ) =>
      a.id != null
        ? updateModel(a.id, { ...a.input, version: a.version })
        : createModel(a.input),
    onSuccess: () => invalidateAi(qc, SEG_MODEL),
  });
}

/** Mutasi mentah hapus model ber-version (server AI-014 bila sudah dipakai). */
export function useHapusModel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: number; version: number }) => deleteModel(id, version),
    onSuccess: () => invalidateAi(qc, SEG_MODEL),
  });
}

/** Mutasi mentah tambah baris harga (append-only — histori harga hidup). */
export function useBuatHarga() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: buatHarga,
    onSuccess: () => invalidateAi(qc, SEG_MODEL),
  });
}

/** Form aksi tambah/ubah model — resolver schema paket; submit → bool. */
export function useModelFormAksi(opts: {
  row?: ModelAiView;
  onVersiBentrok?: () => void;
} = {}) {
  const editing = Boolean(opts.row);
  const form = useForm<ModelFormValues, unknown, ModelAiCreate>({
    resolver: zodResolver(modelAiCreateSchema),
    defaultValues: opts.row
      ? {
          idAiProvider: opts.row.idAiProvider,
          kode: opts.row.kode,
          nama: opts.row.nama,
          konteksWindow: opts.row.konteksWindow,
          maxOutput: opts.row.maxOutput,
          budgetBulanan: opts.row.budgetBulanan,
          mataUang: opts.row.mataUang,
          status: opts.row.status,
          keterangan: opts.row.keterangan,
        }
      : {
          // 0 = belum dipilih — schema paket menolak saat submit (pesan ramah).
          idAiProvider: 0,
          kode: "",
          nama: "",
          konteksWindow: null,
          maxOutput: null,
          // DALAM UANG per bulan (bukan token) — kosong = tanpa batas.
          budgetBulanan: null,
          mataUang: "USD",
          status: "AKTIF",
          keterangan: null,
        },
  });

  const simpan = useSimpanModel();
  const submit = async (v: ModelAiCreate): Promise<boolean> => {
    try {
      await simpan.mutateAsync(
        opts.row
          ? { id: opts.row.id, version: opts.row.version, input: v }
          : { id: null, input: v },
      );
      toast.success(editing ? "Model diperbarui" : "Model dibuat");
      return true;
    } catch (e) {
      if (isVersiBentrok(e)) opts.onVersiBentrok?.();
      applyApiIssues(e, (f, err) => form.setError(f as keyof ModelFormValues, err));
      toast.error(pesanDomainAi(e));
      return false;
    }
  };
  return { form, submit, isPending: simpan.isPending };
}

/** Bentuk form harga = INPUT schema paket `hargaAiBuatSchema`. */
export type HargaFormValues = z.input<typeof hargaAiBuatSchema>;

/** Tanggal hari ini (YYYY-MM-DD) — default mulaiBerlaku baris harga baru. */
function hariIniIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Form aksi tambah baris harga model — JSDoc kontrak: harga baru = baris
 * baru `mulaiBerlaku`, TIDAK mengubah histori harga lama (audit biaya tetap
 * benar). Submit → bool; dialog ditutup komponen dari hasil.
 */
export function useHargaFormAksi(opts: {
  idModel: number;
  onVersiBentrok?: () => void;
} = { idModel: 0 }) {
  const form = useForm<HargaFormValues, unknown, HargaAiBuat>({
    resolver: zodResolver(hargaAiBuatSchema),
    defaultValues: {
      idAiModel: opts.idModel,
      mulaiBerlaku: hariIniIso(),
      hargaInput1m: 0,
      hargaCache1m: 0,
      hargaCacheTulis1m: 0,
      hargaOutput1m: 0,
      sumberHarga: null,
    },
  });

  const tambah = useBuatHarga();
  const submit = async (v: HargaAiBuat): Promise<boolean> => {
    try {
      await tambah.mutateAsync(v);
      toast.success("Baris harga ditambahkan — histori harga lama tidak berubah");
      return true;
    } catch (e) {
      if (isVersiBentrok(e)) opts.onVersiBentrok?.();
      applyApiIssues(e, (f, err) => form.setError(f as keyof HargaFormValues, err));
      toast.error(apiErrorMessage(e));
      return false;
    }
  };
  return { form, submit, isPending: tambah.isPending };
}

/** Aksi hapus model (ConfirmDialog page) — 409 versi bentrok → banner;
 *  409 AI-014 sudah dipakai mencatat pemakaian → toast pesan berkode. */
export function useHapusModelAksi(opts: { onVersiBentrok?: () => void } = {}) {
  const hapusMut = useHapusModel();
  const hapus = async (row: ModelAiView): Promise<boolean> => {
    try {
      await hapusMut.mutateAsync({ id: row.id, version: row.version });
      toast.success("Model dihapus");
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
 * Aksi toggle AKTIF/NONAKTIF model (grid) — PATCH {status, version}; sukses
 * → toast "Model <kode> diaktifkan/dinonaktifkan" + invalidasi model &
 * opsiModel. 409 versi bentrok → banner muat ulang via `onVersiBentrok`.
 * `idPending` = id baris yang sedang toggle (Switch per baris disabled).
 */
export function useUbahStatusModelAksi(opts: { onVersiBentrok?: () => void } = {}) {
  const qc = useQueryClient();
  const mut = useMutation({
    mutationFn: (a: { row: ModelAiView; status: StatusAktifAi }) =>
      updateModel(a.row.id, { status: a.status, version: a.row.version }),
    onSuccess: () => invalidateAi(qc, SEG_MODEL),
  });

  const ubahStatus = async (row: ModelAiView): Promise<boolean> => {
    const target: StatusAktifAi = row.status === "AKTIF" ? "NONAKTIF" : "AKTIF";
    try {
      await mut.mutateAsync({ row, status: target });
      toast.success(
        target === "AKTIF" ? `Model ${row.kode} diaktifkan` : `Model ${row.kode} dinonaktifkan`,
      );
      return true;
    } catch (e) {
      if (isVersiBentrok(e)) {
        opts.onVersiBentrok?.();
        toast.error("Data berubah di server — muat ulang data lalu ulangi.");
      } else {
        toast.error(pesanDomainAi(e));
      }
      return false;
    }
  };
  return {
    ubahStatus,
    idPending: mut.isPending && mut.variables ? mut.variables.row.id : null,
  };
}
