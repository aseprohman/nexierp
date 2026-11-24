/**
 * Tile kategori beranda — dari GET /ecom/portal/kategori (props). Bentuk kartu
 * konsisten kartu produk (grid-produk): box thumbnail full-width aspect-square
 * (`thumbnailUrl` — proxy media same-origin) bila ada; tanpa thumbnail, box
 * memakai inisial nama kategori (tanpa ikon palsu). Tanpa next/image (URL
 * media dinamis dari API) — <img> + loading lazy.
 */

import Link from "next/link";

import { mediaUrl } from "@/lib/media";
import type { EcomKategoriView } from "@nexierp/schemas";

export function KategoriGrid({ kategori }: { kategori: EcomKategoriView[] }) {
  if (kategori.length === 0) return null;

  return (
    <section aria-label="Kategori produk">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-black text-slate-900">Jelajahi Kategori</h2>
        <Link href="/produk" className="text-xs font-bold text-brand-700 hover:text-brand-800">
          Lihat semua →
        </Link>
      </div>
      {/* Kolom mengikuti grid-produk — tile kategori = kartu visual serupa kartu produk. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {kategori.slice(0, 12).map((c) => {
          const thumb = mediaUrl(c.thumbnailUrl);
          return (
            <Link
              key={c.slug}
              href={`/produk?kategori=${encodeURIComponent(c.slug)}`}
              className="group flex h-full flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:ring-brand-300 hover:shadow-md"
            >
              <span className="relative block aspect-square overflow-hidden bg-slate-100">
                {thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={thumb}
                    alt={c.labelPendek ?? c.nama}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                ) : (
                  <span className="grid size-full place-items-center bg-brand-50 text-3xl font-black text-brand-700 transition group-hover:bg-brand-600 group-hover:text-white">
                    {(c.labelPendek ?? c.nama).charAt(0).toUpperCase()}
                  </span>
                )}
              </span>
              <span className="flex flex-1 items-center justify-center gap-1.5 p-3">
                <span className="line-clamp-1 text-xs font-bold text-slate-700">
                  {c.labelPendek ?? c.nama}
                </span>
                <span className="shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-black text-brand-700">
                  {c.jumlahProduk} produk
                </span>
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
