"use client";

/**
 * LokasiPicker & GudangPicker — combobox data referensi kecil (limit 200)
 * dari endpoint master live; menampilkan kode + nama manusiawi.
 */
import { useMemo } from "react";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { useGudangOptions, useLokasiOptions } from "@/modules/inv/hooks";
import type { GudangView, LokasiStokView } from "@nexierp/schemas";

export function LokasiPicker(props: {
  value: number | null;
  onValueChange: (id: number | null, lokasi?: LokasiStokView) => void;
  /** Saring per jenis lokasi (mis. INTERNAL untuk saldo). */
  jenis?: string;
  /** Cascading form (form-event-applier): opsi lokasi hanya dari gudang ini. */
  idGudang?: number | null;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  const lokasi = useLokasiOptions(props.jenis, props.idGudang);

  /**
   * PATCH 10 — hierarki: TOP LEVEL = GUDANG (header non-pilih), anak = lokasi
   * stok (indentasi per tingkat `id_lokasi_induk`). Lokasi tanpa gudang
   * (mis. ADJ-VIRTUAL) masuk grup "Tanpa Gudang" di urutan akhir.
   */
  const options: ComboboxOption[] = useMemo(() => {
    const rows = lokasi.data ?? [];
    const byId = new Map(rows.map((r) => [r.id, r]));
    const tingkat = new Map<number, number>();
    const depthOf = (r: LokasiStokView): number => {
      if (tingkat.has(r.id)) return tingkat.get(r.id)!;
      let d = 0;
      let cur = r.idLokasiInduk != null ? byId.get(r.idLokasiInduk) : undefined;
      const seen = new Set<number>([r.id]);
      while (cur != null && !seen.has(cur.id)) {
        seen.add(cur.id);
        d += 1;
        cur = cur.idLokasiInduk != null ? byId.get(cur.idLokasiInduk) : undefined;
        if (d > 6) break; // anti-siklus
      }
      tingkat.set(r.id, d);
      return d;
    };

    const grup = new Map<string, LokasiStokView[]>();
    for (const r of rows) {
      const key = r.idInvGudang != null ? (r.namaGudang ?? "Gudang") : "Tanpa Gudang";
      const list = grup.get(key) ?? [];
      list.push(r);
      grup.set(key, list);
    }

    const opts: ComboboxOption[] = [];
    const keys = [...grup.keys()].sort((a, b) => {
      if (a === "Tanpa Gudang") return 1;
      if (b === "Tanpa Gudang") return -1;
      return a.localeCompare(b);
    });
    for (const key of keys) {
      opts.push({
        value: `header-${key}`,
        label: key.toUpperCase(),
        hint: "Gudang",
        disabled: true,
      });
      const list = (grup.get(key) ?? []).sort(
        (a, b) => depthOf(a) - depthOf(b) || a.kode.localeCompare(b.kode),
      );
      for (const r of list) {
        const d = depthOf(r);
        opts.push({
          value: String(r.id),
          label: `${"· ".repeat(d)}${r.kode} — ${r.nama}`,
          hint: r.jenis !== "INTERNAL" ? r.jenis : undefined,
          indent: d,
        });
      }
    }
    return opts;
  }, [lokasi.data]);

  return (
    <Combobox
      options={options}
      value={props.value != null ? String(props.value) : undefined}
      onValueChange={(v) => {
        const id = v ? Number(v) : null;
        props.onValueChange(id, (lokasi.data ?? []).find((l) => l.id === id));
      }}
      placeholder={props.placeholder ?? "Pilih lokasi…"}
      searchPlaceholder="Cari kode / nama lokasi…"
      emptyText={lokasi.isLoading ? "Memuat lokasi…" : "Lokasi tidak ditemukan."}
      clearable
      disabled={props.disabled}
      className={props.className}
    />
  );
}

export function GudangPicker(props: {
  value: number | null;
  onValueChange: (id: number | null, gudang?: GudangView) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  const gudang = useGudangOptions();
  const options: ComboboxOption[] = (gudang.data ?? []).map((g) => ({
    value: String(g.id),
    label: `${g.kode} — ${g.nama}`,
  }));
  return (
    <Combobox
      options={options}
      value={props.value != null ? String(props.value) : undefined}
      onValueChange={(v) => {
        const id = v ? Number(v) : null;
        props.onValueChange(id, (gudang.data ?? []).find((g) => g.id === id));
      }}
      placeholder={props.placeholder ?? "Pilih gudang…"}
      searchPlaceholder="Cari kode / nama gudang…"
      emptyText={gudang.isLoading ? "Memuat gudang…" : "Gudang tidak ditemukan."}
      clearable
      disabled={props.disabled}
      className={props.className}
    />
  );
}
