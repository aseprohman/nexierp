/**
 * Grid produk — baris kartu responsif (dipakai katalog, beranda, terkait,
 * wishlist). Data via props; kartu menangani aksinya sendiri.
 */

import { KartuProduk } from "@/modules/shop/components/produk/kartu-produk";
import { Kosong } from "@/components/ui/kosong";
import { Skeleton } from "@/components/ui/kosong";
import type { EcomProdukCardView } from "@nexierp/schemas";

export function GridProduk({
  produk,
  memuat = false,
  kosongJudul,
  kosongPesan,
}: {
  produk: EcomProdukCardView[];
  memuat?: boolean;
  kosongJudul?: string;
  kosongPesan?: string;
}) {
  if (memuat) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
            <Skeleton className="aspect-square rounded-none" />
            <div className="space-y-2 p-3">
              <Skeleton className="h-3.5 w-4/5" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (produk.length === 0) {
    return <Kosong judul={kosongJudul} pesan={kosongPesan} />;
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {produk.map((p) => (
        <KartuProduk key={p.id} produk={p} />
      ))}
    </div>
  );
}
