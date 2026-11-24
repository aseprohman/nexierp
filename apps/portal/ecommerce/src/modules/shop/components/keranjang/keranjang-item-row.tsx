"use client";

/**
 * Baris item keranjang — cover, qty stepper, subtotal, hapus. Aksi via prop
 * callback yang meneruskan ke hook aksi (UI murni).
 */

import Link from "next/link";
import { Minus, Plus, Trash2 } from "lucide-react";

import { rupiah } from "@/lib/format";
import { mediaUrl } from "@/lib/media";
import type { EcomKeranjangItemView } from "@nexierp/schemas";

export function KeranjangItemRow({
  item,
  sedangProses,
  onUbahQty,
  onHapus,
}: {
  item: EcomKeranjangItemView;
  /** Item sedang diproses mutasi (tombol terkunci). */
  sedangProses: boolean;
  onUbahQty: (id: number, qty: number) => void;
  onHapus: (id: number) => void;
}) {
  const cover = mediaUrl(item.coverUrl);

  return (
    <li className="flex gap-3 rounded-2xl bg-white p-3 ring-1 ring-slate-200 sm:gap-4 sm:p-4">
      <Link
        href={item.slug ? `/produk/${encodeURIComponent(item.slug)}` : "#"}
        className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-slate-100 sm:size-24"
      >
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt={item.judul ?? "Item"} className="size-full object-cover" />
        ) : (
          <span className="grid size-full place-items-center text-[10px] font-bold text-slate-400">
            —
          </span>
        )}
      </Link>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="line-clamp-2 text-sm font-bold text-slate-900">
              {item.judul ?? "Produk"}
            </h3>
            {item.varianLabel ? (
              <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
                Varian: {item.varianLabel}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => onHapus(item.id)}
            disabled={sedangProses}
            aria-label="Hapus item"
            className="grid size-8 shrink-0 place-items-center rounded-full text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-black text-brand-700">
            {rupiah(item.hargaSatuan)}
            <span className="ml-1 text-[11px] font-medium text-slate-400">/ pcs</span>
          </p>

          <div className="flex items-center gap-3">
            <p className="text-sm font-extrabold text-slate-900">{rupiah(item.subtotal)}</p>
            <div className="inline-flex items-center rounded-lg ring-1 ring-slate-300">
              <button
                type="button"
                onClick={() => onUbahQty(item.id, item.qty - 1)}
                disabled={sedangProses}
                aria-label="Kurangi jumlah"
                className="grid size-8 place-items-center text-slate-500 transition hover:bg-slate-50 disabled:opacity-50"
              >
                <Minus className="size-3.5" aria-hidden />
              </button>
              <span className="w-9 border-x border-slate-200 py-1.5 text-center text-xs font-bold text-slate-900">
                {item.qty}
              </span>
              <button
                type="button"
                onClick={() => onUbahQty(item.id, item.qty + 1)}
                disabled={sedangProses || (item.stokTersedia != null && item.qty >= item.stokTersedia)}
                aria-label="Tambah jumlah"
                className="grid size-8 place-items-center text-slate-500 transition hover:bg-slate-50 disabled:opacity-50"
              >
                <Plus className="size-3.5" aria-hidden />
              </button>
            </div>
          </div>
        </div>

        {item.stokTersedia != null && item.qty > item.stokTersedia ? (
          <p className="text-[11px] font-bold text-rose-600">
            Melebihi stok tersedia ({item.stokTersedia}) — kurangi jumlah.
          </p>
        ) : null}
      </div>
    </li>
  );
}
