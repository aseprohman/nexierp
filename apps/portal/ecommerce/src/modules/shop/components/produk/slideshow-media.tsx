"use client";

/**
 * Slideshow media produk (lightbox) — klik gambar detail membuka viewer
 * SEMUA asset katalog: navigasi prev/next (wrap-around), keyboard ←→,
 * indikator posisi & strip thumbnail untuk lompat langsung; Esc/klik area
 * kosong menutup. Media dirender langsung via proxy same-origin `mediaUrl()`
 * (kontrak ECOM portal — bukan endpoint JSON). Data via props — tanpa query;
 * komponen UI murni. Scroll latar dikunci selama terbuka.
 */

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Play, X } from "lucide-react";

import { mediaUrl } from "@/lib/media";
import { cn } from "@/lib/utils";
import type { EcomProdukDetailView } from "@nexierp/schemas";

type MediaItem = EcomProdukDetailView["media"][number];

export function SlideshowMedia(props: {
  media: MediaItem[];
  judul: string;
  /** Index asset yang ditampilkan saat lightbox dibuka. */
  indexAwal: number;
  terbuka: boolean;
  tutup: () => void;
}) {
  const { media, judul, indexAwal, terbuka, tutup } = props;
  const [idx, setIdx] = useState(indexAwal);
  const [terbukaLalu, setTerbukaLalu] = useState(terbuka);
  // Sinkron index saat dibuka ulang dari gambar aktif galeri — pola React
  // "adjust state during render" (bukan setState sinkron di effect), pola
  // sama dengan useMediaUrl pustaka media backoffice.
  if (terbuka !== terbukaLalu) {
    setTerbukaLalu(terbuka);
    if (terbuka) setIdx(indexAwal);
  }
  const total = media.length;
  const aktif = media[Math.min(idx, Math.max(total - 1, 0))] ?? null;
  const url = mediaUrl(aktif?.url ?? null);

  const geser = useCallback(
    (delta: number) => {
      if (total <= 1) return;
      setIdx((v) => (v + delta + total) % total);
    },
    [total],
  );

  // Keyboard ←→ navigasi, Esc menutup & kunci scroll latar selama terbuka.
  useEffect(() => {
    if (!terbuka) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") geser(-1);
      else if (e.key === "ArrowRight") geser(1);
      else if (e.key === "Escape") tutup();
    };
    document.addEventListener("keydown", onKey);
    const scrollSebelum = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = scrollSebelum;
    };
  }, [terbuka, tutup, geser]);

  if (!terbuka || !aktif) return null;

  return (
    <div
      className="fixed inset-0 z-100 flex flex-col bg-slate-950/90 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Media produk ${judul}`}
    >
      {/* Bar atas — label asset aktif + counter + tutup */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 text-white sm:px-6">
        <p className="min-w-0 truncate text-sm font-semibold">
          {aktif.alt ?? judul}
        </p>
        <div className="flex shrink-0 items-center gap-3">
          <span className="text-xs font-bold tabular-nums text-slate-300">
            {idx + 1} / {total}
          </span>
          <button
            type="button"
            onClick={tutup}
            aria-label="Tutup slideshow"
            className="grid size-9 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
      </div>

      {/* Kanvas utama — klik area kosong TIDAK menutup (modal bebas autoclose);
          prev/next wrap-around */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-16">
        {url ? (
          aktif.jenis === "VIDEO" ? (
            <video
              key={aktif.id}
              src={url}
              controls
              autoPlay
              className="max-h-full max-w-full rounded-xl"
              aria-label={aktif.alt ?? judul}
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={aktif.id}
              src={url}
              alt={aktif.alt ?? judul}
              className="max-h-full max-w-full rounded-xl object-contain"
            />
          )
        ) : (
          <p className="text-sm font-semibold text-slate-400">Media tidak tersedia.</p>
        )}

        {total > 1 ? (
          <>
            <button
              type="button"
              onClick={() => geser(-1)}
              aria-label="Asset sebelumnya"
              className="absolute top-1/2 left-3 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 sm:left-5"
            >
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => geser(1)}
              aria-label="Asset berikutnya"
              className="absolute top-1/2 right-3 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 sm:right-5"
            >
              <ChevronRight className="size-5" aria-hidden />
            </button>
          </>
        ) : null}
      </div>

      {/* Strip thumbnail — klik untuk lompat langsung ke asset */}
      {total > 1 ? (
        <div className="flex justify-center gap-2 overflow-x-auto px-4 py-3 sm:px-6">
          {media.map((m, i) => {
            const thumb = mediaUrl(m.url);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setIdx(i)}
                aria-label={`Asset ${i + 1}: ${m.alt ?? m.jenis}`}
                aria-current={i === idx}
                className={cn(
                  "relative size-16 shrink-0 overflow-hidden rounded-xl ring-2 transition",
                  i === idx ? "ring-brand-500" : "ring-white/20 hover:ring-white/50",
                )}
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
                  <span className="grid size-full place-items-center bg-slate-800 text-[10px] font-bold text-slate-400">
                    —
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
