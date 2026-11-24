"use client";

/**
 * Baris flash sale beranda — kartu harga flash + hitung mundur periode.
 * Data via props (GET /ecom/portal/flash, server). Item habis kuota
 * ditandai; TANPA data palsu.
 */

import Link from "next/link";
import { useEffect, useState } from "react";
import { BadgePercent } from "lucide-react";

import { formatMundur, persenDiskon, rupiah } from "@/lib/format";
import { mediaUrl } from "@/lib/media";
import type { EcomFlashPublikView } from "@nexierp/schemas";

function MundurFlash({ berakhir }: { berakhir: string }) {
  // sisa = null SAMPAI terpasang di klien — render awal (server + hydrate
  // pertama) deterministik placeholder `--:--:--`; hitungan `Date.now()`
  // dilarang di render (hydration mismatch — server vs client berbeda detik).
  const [sisa, setSisa] = useState<number | null>(null);
  useEffect(() => {
    const hitung = () => setSisa(new Date(berakhir).getTime() - Date.now());
    hitung();
    const t = setInterval(hitung, 1000);
    return () => clearInterval(t);
  }, [berakhir]);
  const habis = sisa != null && sisa <= 0;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-xs font-black ${
        habis ? "bg-slate-200 text-slate-600" : "bg-brand-950 text-white"
      }`}
    >
      {habis ? (
        "Periode berakhir"
      ) : (
        <>
          <BadgePercent className="size-3.5 text-amber-300" aria-hidden />
          {sisa == null ? "--:--:--" : formatMundur(sisa)}
        </>
      )}
    </span>
  );
}

export function FlashStrip({ flash }: { flash: EcomFlashPublikView | null }) {
  if (!flash || flash.items.length === 0) return null;

  return (
    <section aria-label="Flash sale" className="overflow-hidden rounded-3xl bg-white ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-100 bg-gradient-to-r from-amber-50 to-white px-5 py-4">
        <div className="flex items-center gap-3">
          <h2 className="flex items-center gap-2 text-lg font-black text-brand-950">
            <span className="grid size-9 place-items-center rounded-xl bg-amber-400 text-brand-950">
              <BadgePercent className="size-5" aria-hidden />
            </span>
            Flash Sale
          </h2>
          <p className="hidden text-xs font-bold text-slate-500 sm:block">{flash.judul}</p>
        </div>
        <MundurFlash berakhir={flash.periodeBerakhir} />
      </div>

      <div className="flex gap-3 overflow-x-auto p-4">
        {flash.items.map((item) => {
          const cut = persenDiskon(item.hargaFlash, item.hargaNormal);
          const habis = item.terpakai >= item.kuota;
          const cover = mediaUrl(item.coverUrl);
          return (
            <Link
              key={item.slug}
              href={`/produk/${encodeURIComponent(item.slug)}`}
              className={`group relative w-36 shrink-0 overflow-hidden rounded-2xl ring-1 transition hover:-translate-y-0.5 hover:shadow-lg ${
                habis ? "pointer-events-none opacity-60 ring-slate-200" : "ring-slate-200"
              }`}
            >
              <div className="relative aspect-square bg-slate-100">
                {cover ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={cover}
                    alt={item.judul}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                ) : (
                  <span className="grid size-full place-items-center text-[10px] font-bold text-slate-400">
                    Tanpa gambar
                  </span>
                )}
                {cut > 0 ? (
                  <span className="absolute top-0 left-0 rounded-br-xl bg-rose-500 px-2 py-1 text-[11px] font-black text-white">
                    -{cut}%
                  </span>
                ) : null}
                {habis ? (
                  <span className="absolute inset-0 grid place-items-center bg-slate-950/50 text-xs font-black text-white">
                    Kuota Habis
                  </span>
                ) : null}
              </div>
              <div className="space-y-0.5 p-2.5">
                <p className="line-clamp-2 text-[12px] leading-snug font-semibold text-slate-900">
                  {item.judul}
                </p>
                <p className="text-sm font-black text-rose-600">{rupiah(item.hargaFlash)}</p>
                {item.hargaNormal ? (
                  <p className="text-[11px] font-medium text-slate-400 line-through">
                    {rupiah(item.hargaNormal)}
                  </p>
                ) : null}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
