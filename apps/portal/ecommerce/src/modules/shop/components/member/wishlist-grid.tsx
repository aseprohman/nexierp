"use client";

/**
 * Grid wishlist member — kartu produk lengkap (EcomWishlistView) dengan tombol
 * keranjang & hati (hapus). Daftar mengikuti slugs store secara reaktif:
 * hati di kartu yang dihapus otomatis menghilangkan kartu (satu sumber state).
 */

import { useMemo } from "react";

import { Skeleton } from "@/components/ui/kosong";
import { GridProduk } from "@/modules/shop/components/produk/grid-produk";
import { useWishlistList } from "@/modules/shop/hooks/member-hooks";
import { useWishlistStore } from "@/stores/wishlist-store";

export function WishlistGrid() {
  const { wishlist, status } = useWishlistList();
  const slugs = useWishlistStore((s) => s.slugs);

  const produk = useMemo(
    () =>
      wishlist
        .filter((w) => slugs.includes(w.produk.slug))
        .map((w) => w.produk),
    [wishlist, slugs],
  );

  if (status !== "siap") {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="aspect-[3/4] w-full" />
        ))}
      </div>
    );
  }

  return (
    <GridProduk
      produk={produk}
      kosongJudul="Wishlist masih kosong"
      kosongPesan="Tekan ikon hati pada produk yang kamu suka — tersimpan di sini."
    />
  );
}
