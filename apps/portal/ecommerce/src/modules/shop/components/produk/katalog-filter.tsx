"use client";

/**
 * Filter katalog — q / kategori / sort via GET form (server component
 * membaca searchParams). UI murni; tidak ada fetch di sini.
 */

import { useRouter, useSearchParams } from "next/navigation";

import { Select } from "@/components/ui/select";
import type { EcomKategoriView } from "@nexierp/schemas";

const OPSI_SORT = [
  { nilai: "terbaru", label: "Terbaru" },
  { nilai: "terlaris", label: "Terlaris" },
  { nilai: "harga_asc", label: "Harga Termurah" },
  { nilai: "harga_desc", label: "Harga Termahal" },
] as const;

export function KatalogFilter({ kategori }: { kategori: EcomKategoriView[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const q = params.get("q") ?? "";
  const kategoriAktif = params.get("kategori") ?? "";
  const sort = params.get("sort") ?? "terbaru";
  const flash = params.get("flash") === "1";

  const ganti = (kunci: string, nilai: string) => {
    const next = new URLSearchParams(params.toString());
    if (nilai) next.set(kunci, nilai);
    else next.delete(kunci);
    next.delete("page"); // filter berubah → kembali ke halaman 1
    router.push(`/produk${next.toString() ? `?${next.toString()}` : ""}`);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 ring-1 ring-slate-200">
      <Select
        aria-label="Urutkan"
        value={sort}
        onChange={(e) => ganti("sort", e.target.value === "terbaru" ? "" : e.target.value)}
        className="w-auto min-w-40"
      >
        {OPSI_SORT.map((o) => (
          <option key={o.nilai} value={o.nilai}>
            Urutkan: {o.label}
          </option>
        ))}
      </Select>

      <Select
        aria-label="Filter kategori"
        value={kategoriAktif}
        onChange={(e) => ganti("kategori", e.target.value)}
        className="w-auto min-w-44"
      >
        <option value="">Semua kategori</option>
        {kategori.map((c) => (
          <option key={c.slug} value={c.slug}>
            {c.nama}
          </option>
        ))}
      </Select>

      {flash ? (
        <button
          type="button"
          onClick={() => ganti("flash", "")}
          className="rounded-full bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-700 ring-1 ring-amber-200 transition hover:bg-amber-100"
        >
          Flash Sale aktif — hapus ✕
        </button>
      ) : null}

      {q ? (
        <span className="rounded-full bg-brand-50 px-3 py-2 text-xs font-extrabold text-brand-700 ring-1 ring-brand-200">
          Pencarian: “{q}”
        </span>
      ) : null}
    </div>
  );
}
