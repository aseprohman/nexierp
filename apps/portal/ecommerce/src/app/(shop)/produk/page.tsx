/**
 * KATALOG (route `/produk`) — filter kategori/q/sort/flash via searchParams
 * (server component dinamis). Pagination prev/next berbasis query URL.
 */

import { Suspense } from "react";
import Link from "next/link";

import { Skeleton } from "@/components/ui/kosong";
import { KatalogFilter } from "@/modules/shop/components/produk/katalog-filter";
import { GridProduk } from "@/modules/shop/components/produk/grid-produk";
import { ambilKategori, ambilProdukKatalog } from "@/lib/storefront";

export const dynamic = "force-dynamic";

type Sort = "terbaru" | "terlaris" | "harga_asc" | "harga_desc";

export const metadata = { title: "Katalog Produk" };

const SORT_SAH: Sort[] = ["terbaru", "terlaris", "harga_asc", "harga_desc"];

export default async function ProdukPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const ambil = (k: string): string | undefined => {
    const v = sp[k];
    return typeof v === "string" && v ? v : undefined;
  };
  const page = Number(ambil("page") ?? "1") || 1;
  const sortRaw = ambil("sort");
  const sort = SORT_SAH.includes(sortRaw as Sort) ? (sortRaw as Sort) : undefined;

  const [kategori, katalog] = await Promise.all([
    ambilKategori(),
    ambilProdukKatalog({
      page,
      limit: 24,
      q: ambil("q"),
      kategori: ambil("kategori"),
      flash: ambil("flash") === "1",
      sort,
    }),
  ]);

  const tautan = (p: number) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (typeof v === "string" && v && k !== "page") next.set(k, v);
    }
    if (p > 1) next.set("page", String(p));
    return `/produk${next.toString() ? `?${next.toString()}` : ""}`;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-xl font-black text-slate-900">Katalog Produk</h1>
        {katalog.total > 0 ? (
          <p className="text-xs font-bold text-slate-500">
            {katalog.total} produk · halaman {katalog.page}
            {katalog.totalPages > 1 ? ` dari ${katalog.totalPages}` : ""}
          </p>
        ) : null}
      </div>

      <Suspense fallback={<Skeleton className="h-14 w-full" />}>
        <KatalogFilter kategori={kategori} />
      </Suspense>

      <GridProduk
        produk={katalog.data}
        kosongJudul="Produk tidak ditemukan"
        kosongPesan="Coba ubah kata kunci, kategori, atau hapus filter flash."
      />

      {katalog.totalPages > 1 ? (
        <nav aria-label="Navigasi halaman" className="flex items-center justify-center gap-2 pt-2">
          {katalog.page > 1 ? (
            <Link
              href={tautan(katalog.page - 1)}
              className="rounded-full bg-white px-4 py-2 text-xs font-bold text-slate-600 ring-1 ring-slate-200 transition hover:ring-brand-300"
            >
              ← Sebelumnya
            </Link>
          ) : null}
          <span className="text-xs font-bold text-slate-500">
            {katalog.page} / {katalog.totalPages}
          </span>
          {katalog.page < katalog.totalPages ? (
            <Link
              href={tautan(katalog.page + 1)}
              className="rounded-full bg-white px-4 py-2 text-xs font-bold text-slate-600 ring-1 ring-slate-200 transition hover:ring-brand-300"
            >
              Berikutnya →
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
