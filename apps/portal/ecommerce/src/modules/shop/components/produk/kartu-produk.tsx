"use client";

/**
 * Kartu produk marketplace — dipakai di beranda, katalog, terkait, wishlist.
 * Data via props; aksi (wishlist, keranjang) via hook aksi — UI murni.
 * Tanpa next/image (URL media dinamis dari API) — <img> + loading lazy.
 */

import Link from "next/link";
import { Heart, ShoppingBag, Star } from "lucide-react";

import { formatTerjual, persenDiskon, rupiah } from "@/lib/format";
import { mediaUrl } from "@/lib/media";
import { useWishlistAksi } from "@/modules/shop/hooks/member-aksi-hooks";
import { useWishlistStore } from "@/stores/wishlist-store";
import { useKeranjangAksi } from "@/modules/shop/hooks/keranjang-aksi-hooks";
import type { EcomProdukCardView } from "@nexierp/schemas";

const LABEL_BADGE: Record<string, string> = {
  TERLARIS: "Terlaris",
  OFFICIAL: "Official",
  BARU: "Baru",
};

export function KartuProduk({ produk }: { produk: EcomProdukCardView }) {
  const wishlistSlugs = useWishlistStore((s) => s.slugs);
  const { toggle: toggleWishlist, slugProses } = useWishlistAksi();
  const { tambah } = useKeranjangAksi();

  const wished = wishlistSlugs.includes(produk.slug);
  const cut = persenDiskon(produk.hargaWeb, null);
  const cover = mediaUrl(produk.coverUrl);

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:shadow-xl hover:ring-brand-200">
      <Link
        href={`/produk/${encodeURIComponent(produk.slug)}`}
        className="relative block aspect-square overflow-hidden bg-slate-100"
      >
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={cover}
            alt={produk.judul}
            loading="lazy"
            className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <span className="grid size-full place-items-center text-xs font-bold text-slate-400">
            Tanpa gambar
          </span>
        )}
        <div className="absolute top-0 left-0 flex flex-col items-start">
          {cut > 0 ? (
            <span className="rounded-br-2xl bg-rose-500 px-2.5 py-1.5 text-sm font-black text-white shadow-md">
              -{cut}%
            </span>
          ) : null}
          {produk.badge ? (
            <span className="rounded-br-2xl bg-brand-700 px-2.5 py-1.5 text-sm font-black text-white shadow-md">
              {LABEL_BADGE[produk.badge] ?? produk.badge}
            </span>
          ) : null}
        </div>
      </Link>

      <button
        type="button"
        onClick={() => void toggleWishlist(produk.slug)}
        aria-label={wished ? "Hapus dari wishlist" : "Tambah ke wishlist"}
        aria-pressed={wished}
        disabled={slugProses === produk.slug}
        className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-white/90 text-slate-500 shadow-sm backdrop-blur transition hover:text-rose-500"
      >
        <Heart className={`size-4 ${wished ? "fill-rose-500 text-rose-500" : ""}`} aria-hidden />
      </button>

      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <h3 className="line-clamp-2 text-[13px] leading-snug font-semibold text-slate-900">
          <Link
            href={`/produk/${encodeURIComponent(produk.slug)}`}
            className="hover:text-brand-600"
          >
            {produk.judul}
          </Link>
        </h3>

        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-base font-black text-brand-800">{rupiah(produk.hargaWeb)}</span>
        </p>

        <p className="mt-auto flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
          <Star className="size-3 fill-amber-400 text-amber-400" aria-hidden />
          {produk.ratingRataCache ? produk.ratingRataCache.toFixed(1) : "Baru"}
          <span className="text-slate-300">·</span>
          Terjual {formatTerjual(produk.terjualCache)}
        </p>

        <button
          type="button"
          onClick={() => void tambah({ slug: produk.slug, qty: 1 })}
          className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-brand-50 py-2 text-xs font-extrabold text-brand-700 ring-1 ring-brand-100 transition hover:bg-brand-600 hover:text-white hover:ring-brand-600"
        >
          <ShoppingBag className="size-3.5" aria-hidden /> + Keranjang
        </button>
      </div>
    </article>
  );
}
