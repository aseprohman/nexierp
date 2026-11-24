"use client";

/**
 * Galeri media produk — thumbnail kiri/bawah + kanvas utama. Klik gambar
 * utama membuka SLIDESHOW semua asset (`SlideshowMedia` — lightbox navigasi
 * prev/next); thumbnail tetap penukar gambar utama. Data via props (media
 * dari EcomProdukDetailView). Tanpa next/image (URL API dinamis).
 */

import { useState } from "react";
import { Play } from "lucide-react";

import { mediaUrl } from "@/lib/media";
import type { EcomProdukDetailView } from "@nexierp/schemas";
import { SlideshowMedia } from "@/modules/shop/components/produk/slideshow-media";

type MediaItem = EcomProdukDetailView["media"][number];

export function GaleriMedia({ media, judul }: { media: MediaItem[]; judul: string }) {
  const [idx, setIdx] = useState(0);
  const [slideshowIdx, setSlideshowIdx] = useState<number | null>(null);
  const aktif = media[idx] ?? null;
  const url = mediaUrl(aktif?.url ?? null);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-square overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-200">
        {url ? (
          aktif?.jenis === "VIDEO" ? (
            <video src={url} controls className="size-full object-cover" aria-label={judul} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={url}
              alt={aktif?.alt ?? judul}
              className="size-full cursor-zoom-in object-cover"
              onClick={() => setSlideshowIdx(idx)}
            />
          )
        ) : (
          <span className="grid size-full place-items-center text-sm font-bold text-slate-400">
            Tanpa gambar
          </span>
        )}
      </div>

      {media.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {media.map((m, i) => {
            const thumb = mediaUrl(m.url);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setIdx(i)}
                aria-label={`Lihat media ${i + 1}`}
                className={`relative size-16 shrink-0 overflow-hidden rounded-xl ring-2 transition ${
                  i === idx ? "ring-brand-500" : "ring-slate-200 hover:ring-brand-300"
                }`}
              >
                {thumb ? (
                  m.jenis === "VIDEO" ? (
                    <span className="grid size-full place-items-center bg-slate-800 text-white">
                      <Play className="size-5" aria-hidden />
                    </span>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumb} alt="" className="size-full object-cover" loading="lazy" />
                  )
                ) : (
                  <span className="grid size-full place-items-center bg-slate-200 text-[10px] font-bold text-slate-500">
                    —
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Lightbox slideshow semua asset — buka dari klik gambar utama */}
      <SlideshowMedia
        media={media}
        judul={judul}
        indexAwal={slideshowIdx ?? idx}
        terbuka={slideshowIdx !== null}
        tutup={() => setSlideshowIdx(null)}
      />
    </div>
  );
}
