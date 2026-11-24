"use client";

/**
 * WilayahPicker — komponen LINTAS MODUL (dipakai SHP simulasi, INV gudang,
 * dan konsumen alamat berikutnya): lookup berjenjang CORE `/system/wilayah`
 * Provinsi → Kota/Kab → Kecamatan → Kelurahan. Anak tidak difetch sebelum
 * parent dipilih (hooks `enabled`); daftar ≤ 200 baris per induk → Combobox
 * (pencarian klien, clearable) cukup tanpa pagination. Pilih kelurahan →
 * `onPilih` (pemanggil mengisi kode pos/id kelurahan form); nama wilayah hanya
 * state lokal picker. 403 (SET `system.wilayah` belum dipasang) → jatuh ramah
 * ke pesan + input kode pos manual tetap tersedia di form pemanggil.
 *
 * `nilaiAwal` meng-hidrasi picker untuk MODE EDIT (rantai id + nama dari
 * view master — mis. `GudangView.wilayah`); remount (key berubah) me-reset.
 */

import { useState } from "react";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { LABEL_JENIS_KOTA } from "@nexierp/schemas";
import {
  apakahWilayahTerlarang,
  useWilayahKecamatan,
  useWilayahKelurahan,
  useWilayahKota,
  useWilayahProvinsi,
} from "@/lib/wilayah";

/** Hasil pilihan kelurahan — dikirim ke form pemanggil. */
export interface PilihanWilayah {
  idKelurahan: number;
  namaKelurahan: string;
  /** Kode pos resmi Pos Indonesia — null bila belum tercantum di sumber. */
  kodePos: string | null;
  /** Rantai nama "Provinsi › Kota/Kab › Kecamatan › Kelurahan" — info UI saja (TIDAK masuk payload form). */
  rantaiNama: string;
}

/** Hydrasi mode edit — rantai id + nama dari view master wilayah. */
export interface NilaiAwalWilayah {
  idProvinsi: number;
  namaProvinsi: string;
  idKota: number;
  namaKota: string;
  idKecamatan: number;
  namaKecamatan: string;
  idKelurahan: number;
  namaKelurahan: string;
}

export function WilayahPicker(props: {
  label?: string;
  /** Hidrasi awal (edit) — dipakai SEKALI saat mount (state inicial). */
  nilaiAwal?: NilaiAwalWilayah | null;
  onPilih: (p: PilihanWilayah) => void;
}) {
  // State pilihan — LOKAL picker (bukan field schema form pemanggil);
  // nilaiAwal hanya seed state pertama (edit), bukan sumber perubahan.
  const [idProvinsi, setIdProvinsi] = useState<number | null>(
    props.nilaiAwal?.idProvinsi ?? null,
  );
  const [idKota, setIdKota] = useState<number | null>(props.nilaiAwal?.idKota ?? null);
  const [idKecamatan, setIdKecamatan] = useState<number | null>(
    props.nilaiAwal?.idKecamatan ?? null,
  );
  const [idKelurahan, setIdKelurahan] = useState<number | null>(
    props.nilaiAwal?.idKelurahan ?? null,
  );
  const [nama, setNama] = useState(() => ({
    provinsi: props.nilaiAwal?.namaProvinsi ?? "",
    kota: props.nilaiAwal?.namaKota ?? "",
    kecamatan: props.nilaiAwal?.namaKecamatan ?? "",
    kelurahan: props.nilaiAwal?.namaKelurahan ?? "",
  }));

  const provinsi = useWilayahProvinsi();
  const kota = useWilayahKota(idProvinsi);
  const kecamatan = useWilayahKecamatan(idKota);
  const kelurahan = useWilayahKelurahan(idKecamatan);

  const terlarang = provinsi.error != null && apakahWilayahTerlarang(provinsi.error);

  const opsiProvinsi: ComboboxOption[] = (provinsi.data ?? []).map((p) => ({
    value: String(p.id),
    label: p.nama,
    hint: p.kode,
  }));
  const opsiKota: ComboboxOption[] = (kota.data ?? []).map((k) => ({
    value: String(k.id),
    label: k.nama,
    hint: `${LABEL_JENIS_KOTA[k.jenis]} · ${k.provinsiNama}`,
  }));
  const opsiKecamatan: ComboboxOption[] = (kecamatan.data ?? []).map((k) => ({
    value: String(k.id),
    label: k.nama,
    hint: k.kotaNama,
  }));
  const opsiKelurahan: ComboboxOption[] = (kelurahan.data ?? []).map((k) => ({
    value: String(k.id),
    label: k.nama,
    hint: `${k.kecamatanNama}${k.kodePos ? ` · ${k.kodePos}` : ""}`,
  }));

  const pilihProvinsi = (v: string) => {
    const p = (provinsi.data ?? []).find((x) => String(x.id) === v);
    setIdProvinsi(v ? Number(v) : null);
    setIdKota(null);
    setIdKecamatan(null);
    setIdKelurahan(null);
    setNama({ provinsi: p?.nama ?? "", kota: "", kecamatan: "", kelurahan: "" });
  };
  const pilihKota = (v: string) => {
    const k = (kota.data ?? []).find((x) => String(x.id) === v);
    setIdKota(v ? Number(v) : null);
    setIdKecamatan(null);
    setIdKelurahan(null);
    setNama((n) => ({ ...n, kota: k?.nama ?? "", kecamatan: "", kelurahan: "" }));
  };
  const pilihKecamatan = (v: string) => {
    const k = (kecamatan.data ?? []).find((x) => String(x.id) === v);
    setIdKecamatan(v ? Number(v) : null);
    setIdKelurahan(null);
    setNama((n) => ({ ...n, kecamatan: k?.nama ?? "", kelurahan: "" }));
  };
  const pilihKelurahan = (v: string) => {
    const k = (kelurahan.data ?? []).find((x) => String(x.id) === v);
    setIdKelurahan(v ? Number(v) : null);
    setNama((n) => ({ ...n, kelurahan: k?.nama ?? "" }));
    if (k) {
      props.onPilih({
        idKelurahan: k.id,
        namaKelurahan: k.nama,
        kodePos: k.kodePos,
        rantaiNama: [nama.provinsi, nama.kota, nama.kecamatan, k.nama]
          .filter(Boolean)
          .join(" › "),
      });
    }
  };

  if (terlarang) {
    return (
      <div className="grid gap-1 rounded-md border border-dashed p-2">
        <p className="text-xs text-muted-foreground">
          Lookup wilayah tidak tersedia untuk role Anda (butuh izin{" "}
          <code className="font-mono">system.wilayah</code>) — silakan isi kode pos secara
          manual di kolom yang tersedia.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-1 rounded-md border border-dashed p-2">
      <p className="text-xs font-semibold">
        {props.label ?? "Wilayah (Provinsi → Kota/Kab → Kecamatan → Kelurahan)"}
      </p>
      <div className="grid gap-1.5 sm:grid-cols-2">
        <Combobox
          options={opsiProvinsi}
          value={idProvinsi != null ? String(idProvinsi) : undefined}
          onValueChange={pilihProvinsi}
          placeholder={provinsi.isLoading ? "Memuat provinsi…" : "Pilih provinsi…"}
          searchPlaceholder="Cari provinsi…"
          emptyText="Provinsi tidak ditemukan."
          clearable
        />
        <Combobox
          options={opsiKota}
          value={idKota != null ? String(idKota) : undefined}
          onValueChange={pilihKota}
          placeholder={idProvinsi == null ? "Pilih provinsi dulu…" : kota.isLoading ? "Memuat kota/kab…" : "Pilih kota/kabupaten…"}
          searchPlaceholder="Cari kota/kabupaten…"
          emptyText="Kota/kabupaten tidak ditemukan."
          disabled={idProvinsi == null}
          clearable
        />
        <Combobox
          options={opsiKecamatan}
          value={idKecamatan != null ? String(idKecamatan) : undefined}
          onValueChange={pilihKecamatan}
          placeholder={idKota == null ? "Pilih kota dulu…" : kecamatan.isLoading ? "Memuat kecamatan…" : "Pilih kecamatan…"}
          searchPlaceholder="Cari kecamatan…"
          emptyText="Kecamatan tidak ditemukan."
          disabled={idKota == null}
          clearable
        />
        <Combobox
          options={opsiKelurahan}
          value={idKelurahan != null ? String(idKelurahan) : undefined}
          onValueChange={pilihKelurahan}
          placeholder={idKecamatan == null ? "Pilih kecamatan dulu…" : kelurahan.isLoading ? "Memuat kelurahan…" : "Pilih kelurahan/desa…"}
          searchPlaceholder="Cari kelurahan/desa…"
          emptyText="Kelurahan tidak ditemukan."
          disabled={idKecamatan == null}
          clearable
        />
      </div>
      {provinsi.error && (
        <p className="text-xs text-destructive">
          Lookup wilayah gagal — {String((provinsi.error as Error).message)}
        </p>
      )}
      {!provinsi.error && kelurahan.error && (
        <p className="text-xs text-destructive">
          Memuat kelurahan gagal — {String((kelurahan.error as Error).message)}
        </p>
      )}
      {nama.kelurahan && (
        <p className="text-xs text-muted-foreground">
          {[nama.provinsi, nama.kota, nama.kecamatan, nama.kelurahan].filter(Boolean).join(" › ")}
        </p>
      )}
    </div>
  );
}
