"use client";

/**
 * ProdukPicker — combobox pencarian produk dari endpoint lookup live
 * (`/inventory/master/produk/lookup?search=`) — FK ke entitas pakai
 * pencarian server, bukan dropdown ratusan opsi (ui-composer).
 *
 * Mode SERVER Combobox (`muatOpsi`): query diketik di-debounce ke endpoint
 * lookup (limit 200 per muatan) — katalog >200 opsi tetap terjangkau tanpa
 * preload. Preload awal (`useProdukPickerList`) tetap dipakai HANYA untuk
 * resolusi value dari luar (efek kirim objek produk ke pemanggil); objek
 * produk saat memilih datang dari argumen `option` Combobox + cache baris
 * muatan server terakhir.
 */
import { useEffect, useRef } from "react";

import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { fetchProdukLookup } from "@/modules/inv/api/produk-api";
import { useProdukPickerList } from "@/modules/inv/hooks/produk-hooks";
import type { ProdukLookupView } from "@nexierp/schemas";

export function ProdukPicker(props: {
  value: number | null;
  onValueChange: (id: number | null, produk?: ProdukLookupView) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  /** Cache baris lookup muatan server terakhir — resolusi id → objek produk. */
  const barisTerakhirRef = useRef<ProdukLookupView[]>([]);
  // Preload ringan (staleTime 60s) — sumber resolusi value awal dari luar.
  const lookup = useProdukPickerList();

  const keOpsi = (rows: ProdukLookupView[]): ComboboxOption[] =>
    rows.map((p) => ({
      value: String(p.id),
      label: `${p.kodeProduk} — ${p.nama}`,
      hint: `${p.tipe} · ${p.kodeUnit} · stok ${p.saldoOnHand}`,
    }));

  const cariObjek = (id: number | null): ProdukLookupView | undefined => {
    if (id == null) return undefined;
    const semua = [...(lookup.data ?? []), ...barisTerakhirRef.current];
    const unik = new Map(semua.map((p) => [p.id, p]));
    return unik.get(id);
  };

  // Saat daftar lookup awal tiba, kirim objek produk terpilih agar pemanggil
  // bisa menampilkan qtySistem/kodeUnit tanpa fetch kedua.
  useEffect(() => {
    if (props.value == null) return;
    const found = cariObjek(props.value);
    if (found) props.onValueChange(props.value, found);
    // sengaja hanya bereaksi pada perubahan data lookup / value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookup.data, props.value]);

  return (
    <Combobox
      options={[]}
      value={props.value != null ? String(props.value) : undefined}
      onValueChange={(v) => {
        const id = v ? Number(v) : null;
        props.onValueChange(id, cariObjek(id));
      }}
      muatOpsi={(query) =>
        fetchProdukLookup({
          search: query.trim() || undefined,
          limit: 200,
        }).then((rows) => {
          barisTerakhirRef.current = rows;
          return keOpsi(rows);
        })
      }
      placeholder={props.placeholder ?? "Pilih produk…"}
      searchPlaceholder="Cari SKU / nama / barcode…"
      emptyText="Produk tidak ditemukan."
      clearable
      disabled={props.disabled}
      className={props.className}
    />
  );
}
