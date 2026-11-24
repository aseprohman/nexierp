/**
 * BERANDA (route `/`) — hero banner (GET /ecom/portal/banner HERO), flash
 * sale strip (GET /ecom/portal/flash), tile kategori (GET /ecom/portal/
 * kategori), produk terlaris (sort=terlaris), banner strip. Server component
 * dinamis — API belum jalan saat build → section kosong disembunyikan.
 */

import Link from "next/link";

import { BannerStrip } from "@/modules/shop/components/home/banner-strip";
import { FlashStrip } from "@/modules/shop/components/home/flash-strip";
import { HeroSlider } from "@/modules/shop/components/home/hero-slider";
import { KategoriGrid } from "@/modules/shop/components/home/kategori-grid";
import { GridProduk } from "@/modules/shop/components/produk/grid-produk";
import {
  ambilBanner,
  ambilFlashBerjalan,
  ambilKategori,
  ambilProdukTerlaris,
} from "@/lib/storefront";

export const dynamic = "force-dynamic";

export default async function BerandaPage() {
  const [bannerHero, bannerStrip, flash, kategori, terlaris] = await Promise.all([
    ambilBanner("HERO"),
    ambilBanner("STRIP"),
    ambilFlashBerjalan(),
    ambilKategori(),
    ambilProdukTerlaris(12),
  ]);

  return (
    <div className="space-y-8">
      <HeroSlider banner={bannerHero} />
      <FlashStrip flash={flash} />
      <KategoriGrid kategori={kategori} />

      {terlaris.length > 0 ? (
        <section aria-label="Produk terlaris">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-black text-slate-900">Terlaris Minggu Ini</h2>
            <Link
              href="/produk?sort=terlaris"
              className="text-xs font-bold text-brand-700 hover:text-brand-800"
            >
              Lihat semua →
            </Link>
          </div>
          <GridProduk produk={terlaris} />
        </section>
      ) : null}

      <BannerStrip banner={bannerStrip} />
    </div>
  );
}
