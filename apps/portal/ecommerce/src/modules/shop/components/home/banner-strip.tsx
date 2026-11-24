/**
 * Banner strip posisi STRIP beranda — deretan banner horizontal (props).
 */

import Link from "next/link";

import { mediaUrl } from "@/lib/media";
import type { EcomBannerPublikView } from "@nexierp/schemas";

export function BannerStrip({ banner }: { banner: EcomBannerPublikView[] }) {
  if (banner.length === 0) return null;

  return (
    <section aria-label="Promo lainnya" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {banner.slice(0, 3).map((b) => {
        const gambar = mediaUrl(b.gambarUrl);
        const isi = (
          <>
            {gambar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={gambar} alt={b.judul} loading="lazy" className="size-full object-cover" />
            ) : (
              <div className="grid size-full place-items-center bg-gradient-to-br from-brand-600 to-brand-800 p-4 text-center text-sm font-extrabold text-white">
                {b.judul}
              </div>
            )}
            <span className="absolute inset-0 bg-gradient-to-t from-brand-950/60 to-transparent" />
            <span className="absolute bottom-3 left-4 max-w-[80%] truncate text-sm font-extrabold text-white drop-shadow">
              {b.judul}
            </span>
          </>
        );
        return b.tautan ? (
          <Link
            key={b.id}
            href={b.tautan}
            className="relative aspect-[8/3] overflow-hidden rounded-2xl ring-1 ring-slate-200 transition hover:shadow-lg"
          >
            {isi}
          </Link>
        ) : (
          <div key={b.id} className="relative aspect-[8/3] overflow-hidden rounded-2xl ring-1 ring-slate-200">
            {isi}
          </div>
        );
      })}
    </section>
  );
}
