"use client";

/**
 * Daftar item pesanan checkout — murni presentasi (props). Taxatan berat per
 * produk (unit) & berat baris (qty × berat) agar dasar ongkir jelas. Dipakai
 * ringkasan checkout (persisten langkah 1–3) & langkah konfirmasi.
 */

import { rupiah } from "@/lib/format";
import { mediaUrl } from "@/lib/media";
import { beratGramLabel } from "@/modules/shop/types/checkout-types";
import type { EcomKeranjangItemView } from "@nexierp/schemas";

export function CheckoutItemList({ item }: { item: EcomKeranjangItemView[] }) {
  return (
    <ul className="divide-y divide-slate-100">
      {item.map((i) => {
        const cover = mediaUrl(i.coverUrl);
        return (
        <li key={i.id} className="flex items-center gap-3 py-2.5">
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={cover}
              alt={i.judul ?? "Produk"}
              className="size-10 shrink-0 rounded-lg object-cover ring-1 ring-slate-200"
            />
          ) : null}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold text-slate-900">
              {i.judul ?? "Produk"}
            </span>
            <span className="block text-[11px] text-slate-500">
              {i.qty} × {rupiah(i.hargaSatuan)}
              {i.varianLabel ? ` · ${i.varianLabel}` : ""}
              {i.beratGram != null
                ? ` · ${beratGramLabel(i.beratGram)}/pcs — total ${beratGramLabel(
                    i.beratGram * i.qty,
                  )}`
                : ""}
            </span>
          </span>
          <span className="text-sm font-extrabold text-slate-900">
            {rupiah(i.subtotal)}
          </span>
        </li>
        );
      })}
    </ul>
  );
}
