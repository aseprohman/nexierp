"use client";

/**
 * Carousel banner HERO beranda — slide dari GET /ecom/portal/banner (posisi
 * HERO) via props. Tanpa slide statis: kosong = section disembunyikan.
 */

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { mediaUrl } from "@/lib/media";
import type { EcomBannerPublikView } from "@nexierp/schemas";

export function HeroSlider({ banner }: { banner: EcomBannerPublikView[] }) {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (banner.length <= 1) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % banner.length), 6000);
    return () => clearInterval(t);
  }, [banner.length]);

  if (banner.length === 0) return null;

  return (
    <section aria-label="Promo utama" className="relative overflow-hidden rounded-3xl">
      <div className="relative aspect-[4/3] sm:aspect-[21/9] md:aspect-[21/8]">
        {banner.map((s, i) => {
          const g = mediaUrl(s.gambarUrl);
          return (
            <div
              key={s.id}
              className={`absolute inset-0 transition-opacity duration-700 ${
                i === idx ? "opacity-100" : "opacity-0"
              }`}
            >
              {g ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={g} alt={s.judul} className="size-full object-cover" />
              ) : (
                <div className="grid size-full place-items-center bg-gradient-to-br from-brand-700 to-brand-900" />
              )}
              <div className="absolute inset-0 bg-gradient-to-r from-brand-950/70 via-brand-950/30 to-transparent" />
              <div className="absolute inset-0 flex flex-col justify-center gap-3 p-6 text-white md:p-12">
                <span className="w-fit rounded-full bg-amber-400 px-3 py-1 text-[11px] font-black tracking-wider text-brand-950 uppercase">
                  Promo
                </span>
                <h1 className="max-w-xl text-2xl leading-tight font-black text-balance md:text-4xl">
                  {s.judul}
                </h1>
                {s.tautan ? (
                  <Link
                    href={s.tautan}
                    className="w-fit rounded-full bg-white px-5 py-2.5 text-sm font-extrabold text-brand-800 shadow-lg transition hover:bg-amber-300 hover:text-brand-950"
                  >
                    Belanja sekarang →
                  </Link>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {banner.length > 1 ? (
        <>
          <button
            type="button"
            onClick={() => setIdx((i) => (i - 1 + banner.length) % banner.length)}
            aria-label="Banner sebelumnya"
            className="absolute top-1/2 left-3 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-white/80 text-slate-800 shadow transition hover:bg-white"
          >
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => setIdx((i) => (i + 1) % banner.length)}
            aria-label="Banner berikutnya"
            className="absolute top-1/2 right-3 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-white/80 text-slate-800 shadow transition hover:bg-white"
          >
            <ChevronRight className="size-5" aria-hidden />
          </button>
          <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-1.5">
            {banner.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setIdx(i)}
                aria-label={`Ke banner ${i + 1}`}
                className={`h-1.5 rounded-full transition-all ${
                  i === idx ? "w-6 bg-white" : "w-1.5 bg-white/50"
                }`}
              />
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
