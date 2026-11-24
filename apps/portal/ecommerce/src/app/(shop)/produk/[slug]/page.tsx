/**
 * DETAIL PRODUK (route `/produk/[slug]`) — galeri media, harga (hargaWeb),
 * badge, rating + ulasan count, deskripsi, highlights, varian, pre-order
 * chip, indikator stok, aksi keranjang + wishlist, daftar ulasan, produk
 * terkait kategori. Server component dinamis (tanpa generateStaticParams).
 */

import { notFound } from "next/navigation";

import { GaleriMedia } from "@/modules/shop/components/produk/galeri-media";
import { DetailProduk } from "@/modules/shop/components/produk/detail-produk";
import { UlasanList } from "@/modules/shop/components/produk/ulasan-list";
import { GridProduk } from "@/modules/shop/components/produk/grid-produk";
import { ambilProdukDetail, ambilProdukTerkait, ambilUlasanProduk } from "@/lib/storefront";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const produk = await ambilProdukDetail(slug);
  if (!produk) return { title: "Produk tidak ditemukan" };
  return { title: produk.judul };
}

export default async function ProdukDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const produk = await ambilProdukDetail(slug);
  if (!produk) notFound();

  const [ulasan, terkait] = await Promise.all([
    ambilUlasanProduk(slug, 1),
    ambilProdukTerkait(produk.kategoriSlug, slug),
  ]);

  return (
    <div className="space-y-10">
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
        <GaleriMedia media={produk.media} judul={produk.judul} />
        <DetailProduk produk={produk} />
      </div>

      <section aria-label="Ulasan produk">
        <h2 className="mb-4 text-lg font-black text-slate-900">
          Ulasan Pembeli
          {produk.ulasanCountCache ? (
            <span className="ml-2 text-sm font-bold text-slate-400">
              ({produk.ulasanCountCache})
            </span>
          ) : null}
        </h2>
        <UlasanList ulasan={ulasan.data} />
      </section>

      {terkait.length > 0 ? (
        <section aria-label="Produk terkait">
          <h2 className="mb-4 text-lg font-black text-slate-900">Produk Serupa</h2>
          <GridProduk produk={terkait} />
        </section>
      ) : null}
    </div>
  );
}
