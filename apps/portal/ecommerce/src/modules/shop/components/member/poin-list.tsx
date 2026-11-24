"use client";

/**
 * Ledger poin member — daftar mutasi (EARN/REDEEM/HANGUS/KOREKSI) dengan
 * saldo berjalan. Data via hook usePoin; label tipe dari schemas satu sumber.
 */

import { Kosong, Skeleton } from "@/components/ui/kosong";
import { useMember, usePoin } from "@/modules/shop/hooks/member-hooks";
import { tanggal } from "@/lib/format";
import { LABEL_TIPE_POIN_ECOM } from "@nexierp/schemas";

const WARNA_TIPE: Record<string, string> = {
  EARN: "text-emerald-700",
  REDEEM: "text-rose-700",
  HANGUS: "text-slate-400",
  KOREKSI: "text-amber-700",
};

export function PoinList() {
  const { member } = useMember();
  const { ledger, status } = usePoin(1);

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-gradient-to-br from-brand-700 to-brand-900 p-5 text-white">
        <p className="text-xs font-bold text-white/60 uppercase">Saldo poin saat ini</p>
        <p className="mt-1 font-mono text-4xl font-black text-amber-300">
          {member?.saldoPoin ?? 0}
        </p>
        <p className="mt-2 text-[11px] text-white/60">
          Poin diperoleh dari transaksi selesai (CFG-ECOM-14) dan dapat ditukar
          saat checkout transfer manual.
        </p>
      </section>

      <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
        <h2 className="mb-3 text-sm font-extrabold text-slate-900">Mutasi poin</h2>
        {status !== "siap" ? (
          <Skeleton className="h-40 w-full" />
        ) : ledger.length === 0 ? (
          <Kosong
            judul="Belum ada mutasi poin"
            pesan="Selesaikan pesanan untuk mendapatkan poin pertamamu."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {ledger.map((l) => (
              <li key={l.id} className="flex items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={`text-xs font-black uppercase ${WARNA_TIPE[l.tipe] ?? "text-slate-600"}`}>
                      {LABEL_TIPE_POIN_ECOM[l.tipe] ?? l.tipe}
                    </span>
                    <span className="text-sm font-bold text-slate-900">
                      {l.jumlah > 0 ? `+${l.jumlah}` : l.jumlah}
                    </span>
                  </span>
                  <span className="block text-[11px] text-slate-400">
                    {tanggal(l.waktu, true)}
                    {l.referensi ? ` · ${l.referensi}` : ""}
                    {l.catatan ? ` — ${l.catatan}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-xs font-bold text-slate-500">
                  Saldo {l.saldoSetelah}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
