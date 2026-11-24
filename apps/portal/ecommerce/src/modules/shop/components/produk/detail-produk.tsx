"use client";

/**
 * Panel detail produk — harga, badge, rating, varian, qty, pre-order chip,
 * indikator stok, tombol keranjang + wishlist. Aksi via hook (keranjang &
 * wishlist) — tanpa fetch/mutasi inline.
 */

import { useState } from "react";
import { BadgePercent, Heart, Minus, PackageCheck, Plus, ShoppingBag, Star } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { rupiah, formatTerjual } from "@/lib/format";
import { useKeranjangAksi } from "@/modules/shop/hooks/keranjang-aksi-hooks";
import { useWishlistAksi } from "@/modules/shop/hooks/member-aksi-hooks";
import { useWishlistStore } from "@/stores/wishlist-store";
import type { EcomProdukDetailView } from "@nexierp/schemas";

const LABEL_BADGE: Record<string, string> = {
  TERLARIS: "Terlaris",
  OFFICIAL: "Official",
  BARU: "Baru",
};

export function DetailProduk({ produk }: { produk: EcomProdukDetailView }) {
  const [varianLabel, setVarianLabel] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [catatanPreOrder, setCatatanPreOrder] = useState(false);

  const { tambah, slugProses } = useKeranjangAksi();
  const { toggle: toggleWishlist, slugProses: wishlistProses } = useWishlistAksi();
  const wished = useWishlistStore((s) => s.slugs.includes(produk.slug));

  const stok = produk.qtyTersediaCache;
  const stokTampil =
    stok == null
      ? null
      : stok <= 0
        ? "Habis"
        : stok <= produk.batasTampilStok
          ? `Sisa ${stok}`
          : `Tersedia ${stok}`;

  const tambahKeKeranjang = () => {
    if (produk.preOrder && !catatanPreOrder) {
      setCatatanPreOrder(true);
      return;
    }
    void tambah({
      slug: produk.slug,
      qty,
      varianLabel: varianLabel ?? undefined,
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        {produk.badge ? (
          <Badge varian="indigo" className="mb-2">
            {LABEL_BADGE[produk.badge] ?? produk.badge}
          </Badge>
        ) : null}
        <h1 className="text-xl leading-snug font-extrabold text-slate-900 md:text-2xl">
          {produk.judul}
        </h1>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
          <span className="flex items-center gap-1">
            <Star className="size-4 fill-amber-400 text-amber-400" aria-hidden />
            <strong className="text-slate-800">
              {produk.ratingRataCache ? produk.ratingRataCache.toFixed(1) : "Baru"}
            </strong>
            <span>· {produk.ulasanCountCache ?? 0} ulasan</span>
          </span>
          <span className="text-slate-300">|</span>
          <span>Terjual {formatTerjual(produk.terjualCache)}</span>
          <span className="text-slate-300">|</span>
          <span className="font-semibold text-brand-700">{produk.kategoriNama ?? "Umum"}</span>
        </p>
      </div>

      <div className="flex items-baseline gap-3">
        <p className="text-3xl font-black text-brand-700">{rupiah(produk.hargaWeb)}</p>
        {stokTampil ? (
          <Badge varian={stok === null || stok > produk.batasTampilStok ? "hijau" : "amber"}>
            <PackageCheck className="size-3.5" aria-hidden /> {stokTampil}
          </Badge>
        ) : null}
      </div>

      {produk.preOrder ? (
        <div className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
          <p className="flex items-center gap-1.5">
            <BadgePercent className="size-4" aria-hidden /> Produk PRE-ORDER
          </p>
          <p className="mt-1 font-medium text-amber-700">
            {produk.catatanPreOrder ??
              "Pesanan diproses setelah stok datang — estimasi kirim mengikuti jadwal restock."}
          </p>
          {catatanPreOrder ? (
            <p className="mt-1 font-bold text-amber-900">
              Tekan tombol keranjang sekali lagi untuk konfirmasi pre-order.
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Varian — kontrak: varianLabel opsional string. */}
      <div>
        <label
          htmlFor="varian-produk"
          className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase"
        >
          Varian (opsional)
        </label>
        <Input
          id="varian-produk"
          value={varianLabel ?? ""}
          onChange={(e) => setVarianLabel(e.target.value || null)}
          placeholder="mis. Merah, Ukuran L"
          maxLength={300}
        />
      </div>

      {/* Qty */}
      <div>
        <span className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Jumlah
        </span>
        <div className="inline-flex items-center rounded-xl ring-1 ring-slate-300">
          <button
            type="button"
            onClick={() => setQty((q) => Math.max(1, q - 1))}
            aria-label="Kurangi jumlah"
            className="grid size-10 place-items-center text-slate-500 transition hover:bg-slate-50"
          >
            <Minus className="size-4" aria-hidden />
          </button>
          <input
            value={qty}
            onChange={(e) => {
              const n = Number(e.target.value.replace(/\D/g, ""));
              setQty(Number.isFinite(n) && n > 0 ? Math.min(n, 999) : 1);
            }}
            aria-label="Jumlah"
            className="w-12 border-x border-slate-200 py-2 text-center text-sm font-bold text-slate-900 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setQty((q) => Math.min(999, q + 1))}
            aria-label="Tambah jumlah"
            className="grid size-10 place-items-center text-slate-500 transition hover:bg-slate-50"
          >
            <Plus className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      {/* Aksi */}
      <div className="flex flex-wrap gap-2">
        <Button
          ukuran="lg"
          onClick={tambahKeKeranjang}
          memuat={slugProses === produk.slug}
          className="flex-1 sm:flex-none sm:min-w-56"
        >
          <ShoppingBag className="size-4.5" aria-hidden /> + Keranjang
        </Button>
        <Button
          ukuran="lg"
          varian={wished ? "danger" : "outline"}
          onClick={() => void toggleWishlist(produk.slug)}
          memuat={wishlistProses === produk.slug}
          aria-pressed={wished}
        >
          <Heart className={`size-4.5 ${wished ? "fill-white" : ""}`} aria-hidden />
          {wished ? "Di Wishlist" : "Wishlist"}
        </Button>
      </div>

      {/* Deskripsi + highlights */}
      <div className="space-y-3 border-t border-slate-100 pt-5">
        <h2 className="text-sm font-extrabold tracking-wider text-slate-900 uppercase">
          Deskripsi Produk
        </h2>
        {produk.highlights.length > 0 ? (
          <ul className="space-y-1.5">
            {produk.highlights.map((h, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-slate-700">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand-500" aria-hidden />
                {h}
              </li>
            ))}
          </ul>
        ) : null}
        {produk.deskripsi ? (
          <p className="text-sm leading-relaxed whitespace-pre-line text-slate-600">
            {produk.deskripsi}
          </p>
        ) : (
          <p className="text-sm text-slate-400">Belum ada deskripsi.</p>
        )}
      </div>
    </div>
  );
}
