"use client";

/**
 * Langkah 2 checkout — PENGIRIMAN: opsi kurir dihitung OTOMATIS oleh
 * orkestrator begitu langkah ini dibuka dengan kelurahan lengkap (dan ulang
 * saat kelurahan/berat berubah — tombol "Hitung ongkir" dihapus, keputusan
 * pemilik 2026-11-19). Komponen murni menampilkan hasil + pemilihan kurir;
 * berat pesanan tampil agar dasar ongkir jelas.
 */

import { Truck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/kosong";
import { rupiah } from "@/lib/format";
import {
  beratKgLabel,
  type OpsiKirimTerpilih,
} from "@/modules/shop/types/checkout-types";
import type { EcomOpsiKirimView } from "@nexierp/schemas";

export function CheckoutStepPengiriman({
  opsi,
  memuat,
  belumDihitung,
  beratGram,
  terpilih,
  onPilih,
  onLanjut,
  onKembali,
}: {
  opsi: EcomOpsiKirimView | null;
  memuat: boolean;
  /** true = tombol hitung belum ditekan / wilayah belum lengkap. */
  belumDihitung: boolean;
  /** Berat total pesanan (gram) — Σ berat produk × qty, dasar ongkir. */
  beratGram: number;
  terpilih: OpsiKirimTerpilih | null;
  onPilih: (pilihan: OpsiKirimTerpilih) => void;
  onLanjut: () => void;
  onKembali: () => void;
}) {
  return (
    <div className="space-y-5">
      <section
        aria-label="Opsi pengiriman"
        className="rounded-2xl bg-white p-4 ring-1 ring-slate-200"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Truck className="size-4 text-brand-600" aria-hidden /> Pilih
              layanan kurir
            </h2>
            <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
              Berat pesanan · {beratKgLabel(beratGram)}
            </span>
          </div>
        </div>

        {memuat ? (
          <div className="space-y-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : belumDihitung ? (
          <p className="rounded-xl bg-slate-50 p-4 text-center text-xs font-semibold text-slate-500 ring-1 ring-slate-100">
            Lengkapi kelurahan tujuan pada langkah alamat — opsi kurir dihitung
            otomatis sesuai berat pesanan ({beratKgLabel(beratGram)}).
          </p>
        ) : opsi && opsi.opsi.length > 0 ? (
          <ul className="space-y-2">
            {opsi.opsi.map((o) => {
              const aktif = terpilih?.opsiRef === o.opsiRef;
              return (
                <li key={o.opsiRef}>
                  <button
                    type="button"
                    onClick={() =>
                      onPilih({
                        kalkulasiRef: opsi.kalkulasiRef,
                        opsiRef: o.opsiRef,
                        kodeKurir: o.kodeKurir,
                        kodeLayanan: o.kodeLayanan,
                      })
                    }
                    className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left ring-1 transition ${
                      aktif
                        ? "bg-brand-50 ring-2 ring-brand-500"
                        : "bg-white ring-slate-200 hover:ring-brand-300"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`grid size-5 shrink-0 place-items-center rounded-full ring-2 transition ${
                        aktif ? "ring-brand-600" : "ring-slate-300"
                      }`}
                    >
                      {aktif ? <span className="size-2.5 rounded-full bg-brand-600" /> : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-extrabold text-slate-900">
                        {o.namaKurir} — {o.namaLayanan}
                      </span>
                      <span className="block text-[11px] font-semibold text-slate-500">
                        {o.kodeKurir.toUpperCase()} {o.kodeLayanan}
                        {o.etd ? ` · est. ${o.etd}` : ""}
                      </span>
                    </span>
                    <span className="text-sm font-black text-brand-700">
                      {rupiah(o.harga)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-xl bg-rose-50 p-4 text-center text-xs font-bold text-rose-700 ring-1 ring-rose-200">
            Tidak ada opsi kurir — ubah kelurahan tujuan pada langkah alamat, lalu kembali ke sini.
          </p>
        )}
      </section>

      <div className="flex items-center justify-between">
        <Button varian="outline" onClick={onKembali}>
          ← Kembali ke alamat
        </Button>
        <Button ukuran="lg" onClick={onLanjut} disabled={!terpilih}>
          Lanjut ke konfirmasi →
        </Button>
      </div>
    </div>
  );
}
