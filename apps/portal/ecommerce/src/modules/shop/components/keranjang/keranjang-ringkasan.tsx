"use client";

/**
 * Ringkasan keranjang — subtotal, kupon (pasang/lepas), nilai bayar, CTA
 * checkout. Semua data & aksi via props/hook aksi.
 */

import { useState } from "react";
import { Ticket, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { rupiah } from "@/lib/format";

export function KeranjangRingkasan({
  subtotal,
  diskonKupon,
  kuponKode,
  nilaiBayar,
  kosong,
  onPasangKupon,
  onLepasKupon,
  lanjutKeCheckout,
  sedangKupon,
}: {
  subtotal: number;
  diskonKupon: number;
  kuponKode: string | null;
  nilaiBayar: number;
  kosong: boolean;
  onPasangKupon: (kode: string) => void;
  onLepasKupon: () => void;
  lanjutKeCheckout: () => void;
  sedangKupon: boolean;
}) {
  const [kode, setKode] = useState("");

  return (
    <aside className="flex flex-col gap-4 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
      <h2 className="text-base font-extrabold text-slate-900">Ringkasan Belanja</h2>

      <dl className="space-y-2 text-sm">
        <div className="flex justify-between">
          <dt className="text-slate-500">Subtotal</dt>
          <dd className="font-bold text-slate-900">{rupiah(subtotal)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-500">Diskon kupon</dt>
          <dd className="font-bold text-rose-600">
            {diskonKupon > 0 ? `- ${rupiah(diskonKupon)}` : rupiah(0)}
          </dd>
        </div>
        <div className="flex justify-between border-t border-slate-100 pt-2 text-base">
          <dt className="font-extrabold text-slate-900">Nilai bayar</dt>
          <dd className="font-black text-brand-700">{rupiah(nilaiBayar)}</dd>
        </div>
        <p className="text-[11px] text-slate-400">
          Ongkir &amp; poin dihitung saat checkout.
        </p>
      </dl>

      {/* Kupon */}
      <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-100">
        {kuponKode ? (
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-sm font-extrabold text-emerald-700">
              <Ticket className="size-4" aria-hidden /> {kuponKode}
            </p>
            <button
              type="button"
              onClick={onLepasKupon}
              disabled={sedangKupon}
              className="flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-rose-600"
            >
              <X className="size-3.5" aria-hidden /> Lepas
            </button>
          </div>
        ) : (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (kode.trim()) {
                onPasangKupon(kode.trim());
                setKode("");
              }
            }}
          >
            <Input
              value={kode}
              onChange={(e) => setKode(e.target.value.toUpperCase())}
              placeholder="Kode kupon"
              aria-label="Kode kupon"
              className="flex-1"
            />
            <Button type="submit" varian="sekunder" memuat={sedangKupon}>
              Pakai
            </Button>
          </form>
        )}
      </div>

      <Button
        ukuran="lg"
        onClick={lanjutKeCheckout}
        disabled={kosong}
        className="w-full"
      >
        Checkout sekarang →
      </Button>
    </aside>
  );
}
