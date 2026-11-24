/**
 * Ringkasan checkout — DAFTAR ITEM pesanan (dengan berat per produk, tampil
 * di semua langkah), lalu subtotal, kupon, berat + ongkir, biaya layanan,
 * poin, total. Murni presentasi (props).
 */

import { rupiah } from "@/lib/format";
import { CheckoutItemList } from "@/modules/shop/components/checkout/checkout-item-list";
import { beratKgLabel } from "@/modules/shop/types/checkout-types";
import type { EcomKeranjangItemView } from "@nexierp/schemas";

export function CheckoutRingkasan({
  item,
  subtotal,
  diskonKupon,
  ongkir,
  beratGram,
  biayaLayanan,
  poinDitukar,
  total,
}: {
  item: EcomKeranjangItemView[];
  subtotal: number;
  diskonKupon: number;
  ongkir: number | null;
  /** Berat total pesanan (gram) — dasar ongkir, tampil agar biaya jelas. */
  beratGram: number;
  biayaLayanan: number;
  /** Poin ditukar (rupiah setara) — transfer manual saja. */
  poinDitukar: number;
  total: number;
}) {
  return (
    <aside className="flex flex-col gap-4 rounded-2xl bg-white p-5 ring-1 ring-slate-200 lg:sticky lg:top-36">
      <h2 className="text-base font-extrabold text-slate-900">Ringkasan Pesanan</h2>
      <CheckoutItemList item={item} />
      <dl className="space-y-2 text-sm">
        <div className="flex justify-between">
          <dt className="text-slate-500">Subtotal</dt>
          <dd className="font-bold text-slate-900">{rupiah(subtotal)}</dd>
        </div>
        {diskonKupon > 0 ? (
          <div className="flex justify-between">
            <dt className="text-slate-500">Diskon kupon</dt>
            <dd className="font-bold text-rose-600">- {rupiah(diskonKupon)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between">
          <dt className="text-slate-500">
            Ongkir
            <span className="ml-1 text-[11px] font-semibold text-slate-400">
              ({beratKgLabel(beratGram)})
            </span>
          </dt>
          <dd className="font-bold text-slate-900">
            {ongkir == null ? "—" : rupiah(ongkir)}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-500">Biaya layanan</dt>
          <dd className="font-bold text-slate-900">{rupiah(biayaLayanan)}</dd>
        </div>
        {poinDitukar > 0 ? (
          <div className="flex justify-between">
            <dt className="text-emerald-600">Poin ditukar</dt>
            <dd className="font-bold text-emerald-600">- {rupiah(poinDitukar)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between border-t border-slate-100 pt-2 text-base">
          <dt className="font-extrabold text-slate-900">Total bayar</dt>
          <dd className="font-black text-brand-700">{rupiah(total)}</dd>
        </div>
      </dl>
      <p className="text-[11px] leading-relaxed text-slate-400">
        Harga final dihitung ulang server saat checkout (ECOM-BR12). Poin hanya
        berlaku pada metode transfer manual.
      </p>
    </aside>
  );
}
