"use client";

/**
 * Hook AKSI dokumen mutasi — pecahan sub-domain dari `gerakan-hooks.ts`:
 * wiring mutasi + toast + error pindah VERBATIM dari komponen (ajukan/
 * keputusan/batal dokumen, simpan buat-ubah, generate mutasi dari GR PUR).
 * Hook DATA tetap di `gerakan-hooks.ts`, aksi gerakan stok di
 * `gerakan-aksi-hooks.ts`.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import type { z } from "zod";
import { mutasiDokumenCreateSchema } from "@nexierp/schemas";
import type {
  MutasiBatal,
  MutasiDariGr,
  MutasiDokumenView,
  MutasiKeputusan,
} from "@nexierp/schemas";
import type { ComboboxOption } from "@/components/ui/combobox";
import { invalidateInv, SEGMENT_SALDO, useUnitOptions } from "@/modules/inv/hooks";
import { apiErrorMessage } from "@/modules/inv/errors";
import { ajukanMutasiDokumen, batalMutasiDokumen, createMutasiDokumen, generateMutasiDariGr, keputusanMutasiDokumen, updateMutasiDokumen } from "@/modules/inv/api/gerakan-api";
import { useGrEligibleMutasi, useMutasiDokumenDetail, type MutasiForm } from "@/modules/inv/hooks/gerakan-hooks";

/**
 * Generate mutasi DRAFT PENERIMAAN dari GR PUR terpilih — mutasi baru adalah
 * antrean posting baru: list mutasi + gerakan ikut basi, saldo/laporan/
 * dashboard segar setelah posting (SEGMENT_SALDO).
 */
export function useGenerateMutasiDariGr() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: MutasiDariGr) => generateMutasiDariGr(input),
    onSuccess: () => {
      invalidateInv(qc, [["inv", "mutasi"], ["inv", "gerakan"], ...SEGMENT_SALDO]);
    },
  });
}

/* ------------------------------------------------------------------ */
/* Dokumen mutasi (ajukan / keputusan / batal)                          */
/* ------------------------------------------------------------------ */

/** Segmen invalidasi aksi dokumen mutasi: dokumen + gerakan turunannya. */
const SEG_MUTASI_DOK = [["inv", "mutasi"], ["inv", "gerakan"]] as const;
/** Segmen aksi yang hanya menyentuh dokumen (tolak/batal). */
const SEG_MUTASI_ONLY = [["inv", "mutasi"]] as const;

export function useAjukanMutasiDokumen() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: number; version: number }) =>
      ajukanMutasiDokumen(id, { version }),
    onSuccess: () => invalidateInv(qc, SEG_MUTASI_DOK),
  });
}

/** Keputusan SETUJUI/TOLAK — SETUJUI memposting gerakan turunannya. */
export function useKeputusanMutasiDokumen() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: MutasiKeputusan }) =>
      keputusanMutasiDokumen(id, input),
    onSuccess: () => invalidateInv(qc, SEG_MUTASI_DOK),
  });
}

export function useBatalMutasiDokumen() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: MutasiBatal }) =>
      batalMutasiDokumen(id, input),
    onSuccess: () => invalidateInv(qc, SEG_MUTASI_ONLY),
  });
}

/** Simpan dokumen mutasi (buat DRAFT ATAU ubah — REPLACE penuh items). */
export function useSimpanMutasiDokumen() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      a:
        | { id: number; version: number; input: z.output<typeof mutasiDokumenCreateSchema> }
        | { id: null; input: z.output<typeof mutasiDokumenCreateSchema> },
    ) =>
      a.id != null
        ? updateMutasiDokumen(a.id, {
            jenis: a.input.jenis,
            idLokasiSumber: a.input.idLokasiSumber,
            idLokasiTujuan: a.input.idLokasiTujuan,
            tanggalDokumen: a.input.tanggalDokumen,
            alasan: a.input.alasan,
            items: a.input.items,
            /** Optimistic lock dari detail ter-fetch (`sumber.version`) — bukan
             *  dari form (schema create tanpa version; intent asli HEAD: detail
             *  by id di-fetch agar version selalu terkini). */
            version: a.version,
          })
        : createMutasiDokumen(a.input),
    onSuccess: () => invalidateInv(qc, [["inv", "mutasi"], ["inv", "gerakan"]]),
  });
}

/* ------------------------------------------------------------------ */
/* Hook aksi — wiring mutasi+toast+error pindah verbatim dari komponen  */
/* ------------------------------------------------------------------ */

/**
 * Aksi dokumen mutasi (eks AksiDokumen mutasi-dokumen-tab.tsx) — ajukan,
 * setujui & tolak: mutate + toast sukses/error verbatim; `onSelesai`
 * (segarkan list + reset halaman) tetap sinkronisasi UI murni komponen.
 */
export function useDokumenAksi(opts?: { onSelesai?: () => void }) {
  const ajukan = useAjukanMutasiDokumen();
  const setujui = useKeputusanMutasiDokumen();
  const tolak = useKeputusanMutasiDokumen();
  const gagal = (e: Error) => toast.error(apiErrorMessage(e));

  const onAjukan = (dok: MutasiDokumenView) =>
    ajukan.mutate(
      { id: dok.id, version: dok.version },
      {
        onSuccess: (d) => {
          toast.success(`${d.kode}: ${d.status}`);
          opts?.onSelesai?.();
        },
        onError: gagal,
      },
    );
  const onSetujui = (dok: MutasiDokumenView) =>
    setujui.mutate(
      { id: dok.id, input: { keputusan: "SETUJUI" } },
      {
        onSuccess: (d) => {
          toast.success(`${d.kode} disetujui — ${d.jumlahGerakanDiposting} gerakan diposting`);
          opts?.onSelesai?.();
        },
        onError: gagal,
      },
    );
  const onTolak = (dok: MutasiDokumenView) =>
    tolak.mutate(
      { id: dok.id, input: { keputusan: "TOLAK", alasan: "Ditolak via UI" } },
      {
        onSuccess: (d) => {
          toast.success(`${d.kode} ditolak`);
          opts?.onSelesai?.();
        },
        onError: gagal,
      },
    );

  return {
    onAjukan,
    onSetujui,
    onTolak,
    isPendingAjukan: ajukan.isPending,
    isPendingSetujui: setujui.isPending,
    isPendingTolak: tolak.isPending,
  };
}

/**
 * Aksi batal dokumen mutasi (eks BatalDokumenDialog mutasi-dokumen-tab.tsx) —
 * mutate + toast sukses/error verbatim; tutup dialog, segarkan & reset alasan
 * dari HASIL submit di komponen.
 */
export function useBatalDokumenAksi() {
  const batal = useBatalMutasiDokumen();

  const submit = async (id: number, alasan: string): Promise<boolean> => {
    try {
      const d = await batal.mutateAsync({ id, input: { alasan } });
      toast.success(`${d.kode} dibatalkan`);
      return true;
    } catch (e) {
      toast.error(apiErrorMessage(e));
      return false;
    }
  };

  return { submit, isPending: batal.isPending };
}

/**
 * Aksi form dokumen mutasi buat/ubah (eks DokumenMutasiDialog — kini
 * halaman mutasi-dokumen-form.tsx) — detail by id/token (boundary fetch,
 * pola pemasok PUR) + useForm + useFieldArray + reset saat detail tiba +
 * mutate + toast verbatim; sumber & papan form dikembalikan untuk render.
 */
export function useDokumenMutasiFormAksi(
  /** null = mode buat; token/numeric id = mode ubah. */
  idToken: number | string | null,
  enabled: boolean,
  opsi?: { jenisAwal?: MutasiForm["jenis"] },
) {
  const unit = useUnitOptions();
  const editing = idToken != null;

  // Mode ubah — detail by id/token (boundary fetch): list ringkas tidak
  // menjamin items terisi dan version bisa sudah berubah.
  const detail = useMutasiDokumenDetail(idToken, enabled && editing);
  const sumber = editing ? (detail.data ?? null) : null;

  const form = useForm<MutasiForm, unknown, z.output<typeof mutasiDokumenCreateSchema>>({
    resolver: zodResolver(mutasiDokumenCreateSchema),
    // Mode ubah: nilai awal = default buat; detail tiba → form.reset ke
    // sumber kebenaran (idiom effect di bawah).
    defaultValues: {
      // Dokumen mutasi hanya JENIS_MUTASI (view enum lebih luas — dipakai
      // bersama gerakan stok); jenis awal ditentukan pemilik halaman.
      jenis: opsi?.jenisAwal ?? "TRANSFER_INTERNAL",
      // PATCH 08 — lokasi milik header (pola DO); 0 = belum dipilih.
      idLokasiSumber: 0,
      idLokasiTujuan: 0,
      tanggalDokumen: new Date().toISOString().slice(0, 10),
      alasan: "",
      items: [],
    },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });

  // Detail tiba belakangan → form di-reset ke sumber kebenaran (idiom effect
  // untuk nilai yang menulis balik form — sama dengan qty sistem penyesuaian).
  useEffect(() => {
    if (editing && detail.data) {
      form.reset({
        jenis: detail.data.jenis as MutasiForm["jenis"],
        idLokasiSumber: detail.data.idLokasiSumber,
        idLokasiTujuan: detail.data.idLokasiTujuan,
        tanggalDokumen: detail.data.tanggalDokumen.slice(0, 10),
        alasan: detail.data.alasan ?? "",
        items: detail.data.items.map((it) => ({
          idInvProduk: it.idInvProduk,
          idInvLotSerial: it.idInvLotSerial,
          idInvUnitUkur: it.idInvUnitUkur,
          qtyDiminta: it.qtyDiminta,
        })),
      });
    }
  }, [editing, detail.data, form]);

  const unitOptions: ComboboxOption[] = (unit.data ?? []).map((u) => ({
    value: String(u.id),
    label: `${u.kode} — ${u.nama}`,
  }));

  const simpan = useSimpanMutasiDokumen();
  const submit = async (v: z.output<typeof mutasiDokumenCreateSchema>): Promise<boolean> => {
    try {
      // Guard optimistic lock — mode ubah wajib menunggu detail ter-fetch
      // (version dari detail); jangan kirim apa-apa bila belum ada.
      if (editing && sumber == null) {
        toast.error("Detail dokumen belum termuat — muat ulang halaman.");
        return false;
      }
      const d = await simpan.mutateAsync(
        sumber
          ? { id: sumber.id, version: sumber.version, input: v }
          : { id: null, input: v },
      );
      toast.success(editing ? `Dokumen ${d.kode} diperbarui` : `Dokumen ${d.kode} dibuat (DRAFT)`);
      return true;
    } catch (e) {
      toast.error(apiErrorMessage(e));
      return false;
    }
  };

  return { form, fields, append, remove, sumber, unitOptions, submit, isPending: simpan.isPending };
}

/**
 * Aksi generate mutasi dari GR PUR (eks DialogGenerateGr mutasi-dokumen-tab.tsx)
 * — daftar GR eligible (diambil saat dialog terbuka) + mutate + toast verbatim
 * (label nomor GR dari baris terpilih); tutup dialog, segarkan & buka draft
 * hasil generate dari HASIL submit di komponen.
 */
export function useGenerateGrAksi(extra?: { enabled?: boolean }) {
  const gr = useGrEligibleMutasi({ enabled: extra?.enabled });
  const generate = useGenerateMutasiDariGr();
  const rows = gr.data ?? [];

  const submit = async (
    pilih: number | null,
    idLokasiTujuan: number | null,
  ): Promise<MutasiDokumenView | null> => {
    if (pilih == null) return null;
    const terpilih = rows.find((r) => r.idPurPenerimaan === pilih) ?? null;
    try {
      const dok = await generate.mutateAsync({ idPurPenerimaan: pilih, idLokasiTujuan });
      toast.success(`Mutasi ${dok.kode} dibuat dari ${terpilih?.nomorGr ?? "GR"}`);
      return dok;
    } catch (e) {
      toast.error(apiErrorMessage(e));
      return null;
    }
  };

  return { gr, submit, isPending: generate.isPending };
}
