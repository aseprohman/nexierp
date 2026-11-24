"use client";

/**
 * Chip hitung mundur kedaluwarsa bayar (CFG-ECOM-13) — detik berjalan;
 * 00:00:00 saat lewat. UI murni.
 */

import { useEffect, useState } from "react";
import { Timer } from "lucide-react";

import { formatMundur } from "@/lib/format";

export function HitungMundur({
  kedaluwarsaAt,
  berakhir,
}: {
  kedaluwarsaAt: string | null;
  /** Dipanggil sekali saat mundur mencapai nol (refetch status). */
  berakhir?: () => void;
}) {
  // sisa = null SAMPAI terpasang di klien — render awal (server + hydrate
  // pertama) deterministik placeholder `--:--:--`; hitungan `Date.now()`
  // dilarang di render (hydration mismatch — server vs client berbeda detik).
  const [sisa, setSisa] = useState<number | null>(null);

  useEffect(() => {
    if (!kedaluwarsaAt) return;
    // Nilai nyata via timeout 0 (bukan setState sinkron — react-hooks
    // set-state-in-effect); interval menyusul tiap detik.
    const hitung = () => {
      const nilai = new Date(kedaluwarsaAt).getTime() - Date.now();
      setSisa(nilai);
      if (nilai <= 0) berakhir?.();
      return nilai <= 0;
    };
    const segera = setTimeout(hitung, 0);
    const t = setInterval(() => {
      if (hitung()) clearInterval(t);
    }, 1000);
    return () => {
      clearTimeout(segera);
      clearInterval(t);
    };
  }, [kedaluwarsaAt, berakhir]);

  if (!kedaluwarsaAt) return null;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-sm font-black ${
        sisa != null && sisa <= 0
          ? "bg-rose-100 text-rose-700"
          : sisa != null && sisa < 3600_000
            ? "bg-amber-100 text-amber-800"
            : "bg-brand-950 text-white"
      }`}
      aria-label="Waktu tersisa pembayaran"
    >
      <Timer className="size-4" aria-hidden /> {sisa == null ? "--:--:--" : formatMundur(sisa)}
    </span>
  );
}
