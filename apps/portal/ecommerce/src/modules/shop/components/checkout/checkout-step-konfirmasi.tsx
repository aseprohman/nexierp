"use client";

/**
 * Langkah 3 checkout — KONFIRMASI & BAYAR: ringkasan item, metode bayar
 * (GATEWAY / TRANSFER_MANUAL), poin redeem (transfer manual saja), catatan.
 * Submit → hook aksi checkout (POST /ecom/checkout) → redirect pembayaran.
 */

import { CreditCard, Landmark, ShoppingBag } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { rupiah } from "@/lib/format";
import { CheckoutItemList } from "@/modules/shop/components/checkout/checkout-item-list";
import { useMember } from "@/modules/shop/hooks/member-hooks";
import type { EcomChannelBayarView, EcomKeranjangItemView, MetodeBayarEcom } from "@nexierp/schemas";

/** Poin → rupiah setara: 1 poin = Rp1 (koversi portal; server validasi cap). */
const POIN_PER_RUPIAH = 1;

/** Label biaya layanan channel (informasi — final dibekukan server PGW). */
function labelFee(c: EcomChannelBayarView): string {
  if (c.feeJenis === "PERSEN") return `biaya ${c.feePersen != null ? (c.feePersen * 100).toFixed(1).replace(".", ",") : "?"}%`;
  if (c.feeJenis === "NOMINAL") return `biaya ${rupiah(c.feeNominal ?? 0)}`;
  if (c.feeJenis === "CAMPURAN") return `biaya ${(c.feePersen ?? 0) * 100}% + ${rupiah(c.feeNominal ?? 0)}`;
  return "tanpa biaya layanan";
}

export function CheckoutStepKonfirmasi({
  item,
  metodeBayar,
  onMetodeBayar,
  channels,
  idPgwChannel,
  onIdPgwChannel,
  poinDitukar,
  onPoinDitukar,
  catatan,
  onCatatan,
  total,
  sedangProses,
  onSubmit,
  onKembali,
}: {
  item: EcomKeranjangItemView[];
  metodeBayar: MetodeBayarEcom;
  onMetodeBayar: (m: MetodeBayarEcom) => void;
  channels: EcomChannelBayarView[];
  idPgwChannel: number | null;
  onIdPgwChannel: (id: number | null) => void;
  poinDitukar: number;
  onPoinDitukar: (n: number) => void;
  catatan: string;
  onCatatan: (s: string) => void;
  total: number;
  sedangProses: boolean;
  onSubmit: () => void;
  onKembali: () => void;
}) {
  const { member } = useMember();
  const saldoPoin = member?.saldoPoin ?? 0;
  const maksPoin = Math.min(
    saldoPoin,
    Math.floor((total * 50) / 100) * POIN_PER_RUPIAH, // cap portal 50% total
  );

  return (
    <div className="space-y-5">
      {/* Item — berat per produk tercantum (CheckoutItemList) */}
      <section aria-label="Item pesanan" className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <ShoppingBag className="size-4 text-brand-600" aria-hidden /> Item
          pesanan ({item.length})
        </h2>
        <CheckoutItemList item={item} />
      </section>

      {/* Metode bayar */}
      <section aria-label="Metode pembayaran" className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
        <h2 className="mb-3 text-sm font-extrabold text-slate-900">Metode pembayaran</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              {
                nilai: "GATEWAY",
                label: "Bayar Online",
                desc: "Virtual Account, QRIS, e-wallet — bayar instan",
                icon: CreditCard,
              },
              {
                nilai: "TRANSFER_MANUAL",
                label: "Transfer Manual",
                desc: "Transfer bank + unggah bukti",
                icon: Landmark,
              },
            ] as const
          ).map((m) => (
            <button
              key={m.nilai}
              type="button"
              onClick={() => onMetodeBayar(m.nilai)}
              className={`flex items-start gap-3 rounded-2xl p-3 text-left ring-1 transition ${
                metodeBayar === m.nilai
                  ? "bg-brand-50 ring-2 ring-brand-500"
                  : "bg-white ring-slate-200 hover:ring-brand-300"
              }`}
            >
              <m.icon className="mt-0.5 size-5 text-brand-600" aria-hidden />
              <span>
                <span className="block text-sm font-extrabold text-slate-900">{m.label}</span>
                <span className="block text-[11px] text-slate-500">{m.desc}</span>
              </span>
            </button>
          ))}
        </div>

        {/* Channel GATEWAY — pilihan pembeli dari channel AKTIF admin
            (keputusan pemilik 2026-11-19; kosong = gateway tak tersedia).
            Fallback server: channel AKTIF pertama bila tidak memilih. */}
        {metodeBayar === "GATEWAY" ? (
          channels.length === 0 ? (
            <p className="mt-3 rounded-xl bg-amber-50 p-3 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-100">
              Metode bayar online belum tersedia — belum ada channel aktif (hubungi toko).
            </p>
          ) : (
            <div className="mt-3 space-y-1.5" role="radiogroup" aria-label="Channel pembayaran">
              {channels.map((c) => (
                <label
                  key={c.idPgwChannel}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm ring-1 transition ${
                    idPgwChannel === c.idPgwChannel || (idPgwChannel == null && channels[0]?.idPgwChannel === c.idPgwChannel)
                      ? "bg-brand-50 ring-2 ring-brand-500"
                      : "bg-white ring-slate-200 hover:ring-brand-300"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="channel-bayar"
                      className="accent-brand-600"
                      checked={idPgwChannel === c.idPgwChannel || (idPgwChannel == null && channels[0]?.idPgwChannel === c.idPgwChannel)}
                      onChange={() => onIdPgwChannel(c.idPgwChannel)}
                    />
                    <span className="font-bold text-slate-900">{c.nama}</span>
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500">{labelFee(c)}</span>
                </label>
              ))}
            </div>
          )
        ) : null}

        {/* Poin redeem — transfer manual saja (schema superRefine). */}
        {metodeBayar === "TRANSFER_MANUAL" ? (
          <div className="mt-3 rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-100">
            <label htmlFor="ck-poin" className="block text-xs font-extrabold text-emerald-800 uppercase">
              Tukar poin ({saldoPoin} tersedia)
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="ck-poin"
                type="range"
                min={0}
                max={maksPoin}
                step={1}
                value={Math.min(poinDitukar, maksPoin)}
                onChange={(e) => onPoinDitukar(Number(e.target.value))}
                className="h-2 w-full accent-emerald-600"
                disabled={maksPoin === 0}
              />
              <span className="w-24 text-right text-sm font-black text-emerald-700">
                {rupiah(poinDitukar)}
              </span>
            </div>
            {maksPoin === 0 ? (
              <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                Poin belum bisa ditukar (saldo kosong / melebihi cap).
              </p>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Catatan */}
      <section aria-label="Catatan pesanan" className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
        <label htmlFor="ck-catatan" className="mb-1.5 block text-sm font-extrabold text-slate-900">
          Catatan untuk penjual (opsional)
        </label>
        <Textarea
          id="ck-catatan"
          value={catatan}
          onChange={(e) => onCatatan(e.target.value)}
          rows={2}
          maxLength={300}
          placeholder="mis. Titip warna sesuai varian yang tersedia"
        />
      </section>

      <div className="flex items-center justify-between">
        <Button varian="outline" onClick={onKembali}>
          ← Kembali ke pengiriman
        </Button>
        <Button ukuran="lg" onClick={onSubmit} memuat={sedangProses}>
          Buat pesanan · {rupiah(total)}
        </Button>
      </div>
    </div>
  );
}
