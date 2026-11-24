/**
 * Daftar ulasan produk publik (EcomReviewPublikView) + balasan penjual.
 * Server component — data via props.
 */

import { Star } from "lucide-react";

import { tanggal } from "@/lib/format";
import { Kosong } from "@/components/ui/kosong";
import type { EcomReviewPublikView } from "@nexierp/schemas";

function Bintang({ nilai }: { nilai: number }) {
  return (
    <span className="flex items-center gap-0.5" aria-label={`Rating ${nilai} dari 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`size-3.5 ${n <= nilai ? "fill-amber-400 text-amber-400" : "text-slate-300"}`}
          aria-hidden
        />
      ))}
    </span>
  );
}

export function UlasanList({ ulasan }: { ulasan: EcomReviewPublikView[] }) {
  if (ulasan.length === 0) {
    return (
      <Kosong
        judul="Belum ada ulasan"
        pesan="Jadi yang pertama memberi ulasan setelah membeli produk ini."
      />
    );
  }

  return (
    <ul className="space-y-4">
      {ulasan.map((u) => (
        <li key={u.id} className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            <span className="grid size-9 place-items-center rounded-full bg-brand-100 text-xs font-black text-brand-700">
              {u.penulisNama.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-slate-900">{u.penulisNama}</p>
              <p className="text-[11px] text-slate-400">{tanggal(u.createdAt)}</p>
            </div>
            <span className="ml-auto">
              <Bintang nilai={u.rating} />
            </span>
          </div>
          {u.isi ? <p className="mt-3 text-sm leading-relaxed text-slate-700">{u.isi}</p> : null}
          {u.balasan ? (
            <div className="mt-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-100">
              <p className="text-[11px] font-extrabold tracking-wider text-brand-700 uppercase">
                Balasan Penjual
              </p>
              <p className="mt-1 text-sm text-slate-600">{u.balasan}</p>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
