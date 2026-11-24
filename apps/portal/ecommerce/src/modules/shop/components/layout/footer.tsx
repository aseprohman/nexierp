/**
 * Footer portal (pola mockup 2026-11-22): brand + Metode Pembayaran (logo
 * channel pgw — PNG dari Wikimedia Commons di `public/metode-bayar/`) +
 * kontak. Server component — tanpa props data (kategori cukup di navbar).
 */

import Link from "next/link";
import { Landmark, Mail, MapPin } from "lucide-react";

/** Channel pgw — sumber logo PNG (public/metode-bayar/). QRIS resmi putih →
 *  chip ungu; bank = chip putih. */
const METODE_BAYAR: { alt: string; img: string; chip?: "ungu" }[] = [
  { alt: "QRIS", img: "/metode-bayar/qris.png", chip: "ungu" },
  { alt: "Virtual Account BCA", img: "/metode-bayar/bca.png" },
  { alt: "Virtual Account BNI", img: "/metode-bayar/bni.png" },
  { alt: "Virtual Account BRI", img: "/metode-bayar/bri.png" },
  { alt: "Virtual Account Permata", img: "/metode-bayar/permata.png" },
  { alt: "Virtual Account CIMB Niaga", img: "/metode-bayar/cimb.png" },
  { alt: "Virtual Account BSI", img: "/metode-bayar/bsi.png" },
];

export function Footer() {
  return (
    <footer className="mt-16 bg-brand-950 text-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 md:grid-cols-2 md:px-6 lg:grid-cols-4 lg:px-8">
        {/* Brand — ringkas + slogan */}
        <div>
          <Link href="/" className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-brand-500 to-brand-700 text-sm font-black text-white">
              N
            </span>
            <span className="text-lg font-black tracking-tight">
              Nexi<span className="text-amber-400">Shop</span>
            </span>
          </Link>
          <p className="mt-3 text-sm font-bold text-amber-300/90">
            Mitra UMKM Naik Kelas &amp; Go Digital
          </p>
        </div>

        {/* Metode Pembayaran — area utama footer */}
        <nav aria-label="Metode Pembayaran" className="lg:col-span-2">
          <h3 className="text-sm font-extrabold tracking-widest text-amber-300 uppercase">
            Metode Pembayaran
          </h3>
          <ul className="mt-5 flex flex-wrap gap-2.5">
            {METODE_BAYAR.map((m) => (
              <li
                key={m.alt}
                className={`flex h-12 w-[112px] items-center justify-center rounded-lg px-2.5 ${
                  m.chip === "ungu" ? "bg-[#4A2A7A]" : "bg-white/95"
                }`}
              >
                <img
                  src={m.img}
                  alt={m.alt}
                  loading="lazy"
                  className="max-h-7 w-auto object-contain"
                />
              </li>
            ))}
            <li className="flex h-12 items-center justify-center gap-2 rounded-lg bg-white/95 px-3.5">
              <Landmark className="size-4 text-slate-700" aria-hidden />
              <span className="text-xs font-bold text-slate-700">Transfer Manual</span>
            </li>
          </ul>
        </nav>

        {/* Kontak */}
        <div>
          <h3 className="text-sm font-extrabold tracking-widest text-amber-300 uppercase">
            Layanan Pelanggan
          </h3>
          <ul className="mt-5 space-y-4 text-sm text-white/60">
            <li className="flex items-start gap-3">
              <MapPin className="mt-0.5 size-4 shrink-0 text-amber-300" aria-hidden />
              Menara NexiERP Lt. 21, Jl. Jend. Sudirman Kav. 52, Jakarta Selatan
            </li>
            <li className="flex items-center gap-3">
              <Mail className="size-4 shrink-0 text-amber-300" aria-hidden />
              cs@nexishop.id
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto max-w-7xl px-4 py-6 text-center text-xs text-white/40 md:px-6 lg:px-8">
          <p>© 2026 NexiShop — Portal toko online NexiERP.</p>
        </div>
      </div>
    </footer>
  );
}
