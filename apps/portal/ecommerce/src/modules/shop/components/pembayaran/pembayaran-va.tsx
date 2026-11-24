"use client";

/**
 * Layar pembayaran VIRTUAL ACCOUNT (keputusan pemilik 2026-11-19) — nomor VA
 * yang digenerate vendor (pgw_transaksi.detail_vendor via endpoint
 * /pesanan/:nomor/pembayaran): nomor besar + tombol salin, total tagihan
 * (nilaiTotal + biayaLayanan), kedaluwarsa, instruksi ATM/m-banking. Murni
 * tampilan — data via props; status terbayar diurus panel induk (polling).
 */

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { rupiah, tanggal } from "@/lib/format";
import type { EcomPembayaranGatewayView } from "@nexierp/schemas";

export function PembayaranVa({ data }: { data: EcomPembayaranGatewayView }) {
  const [tersalin, setTersalin] = useState(false);

  const salin = async () => {
    if (!data.vaNumber) return;
    try {
      await navigator.clipboard.writeText(data.vaNumber);
      setTersalin(true);
      toast.success("Nomor Virtual Account disalin.");
      setTimeout(() => setTersalin(false), 2000);
    } catch {
      toast.error("Gagal menyalin — salin manual dari tampilan.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-extrabold text-slate-900">
          {data.namaChannel ?? "Virtual Account"}
        </h2>
        <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-extrabold text-brand-700 ring-1 ring-brand-100">
          Virtual Account
        </span>
      </div>

      {/* Nomor VA */}
      <div className="rounded-2xl bg-brand-50/60 p-4 ring-1 ring-brand-100">
        <p className="text-[11px] font-extrabold tracking-wider text-slate-500 uppercase">
          Nomor Virtual Account {data.vaBank ? `— ${data.vaBank}` : ""}
        </p>
        <div className="mt-1.5 flex items-center justify-between gap-3">
          <p className="min-w-0 break-all font-mono text-xl font-black tracking-wide text-slate-900 sm:text-2xl">
            {data.vaNumber}
          </p>
          <Button varian="outline" ukuran="sm" onClick={() => void salin()} className="shrink-0">
            {tersalin ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            {tersalin ? "Tersalin" : "Salin"}
          </Button>
        </div>
      </div>

      {/* Total + kedaluwarsa */}
      <dl className="space-y-2 text-sm">
        <div className="flex justify-between border-t border-slate-100 pt-2 text-base">
          <dt className="font-extrabold">Total tagihan</dt>
          <dd className="font-black text-brand-700">{rupiah(data.totalBayar)}</dd>
        </div>
        {data.biayaLayanan > 0 ? (
          <div className="flex justify-between text-xs text-slate-500">
            <dt>Termasuk biaya layanan</dt>
            <dd>{rupiah(data.biayaLayanan)}</dd>
          </div>
        ) : null}
        {data.waktuKadaluarsa ? (
          <div className="flex justify-between text-xs text-slate-500">
            <dt>Bayar sebelum</dt>
            <dd className="font-bold">{tanggal(data.waktuKadaluarsa, true)}</dd>
          </div>
        ) : null}
      </dl>

      {/* Instruksi ringkas */}
      <details className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 ring-1 ring-slate-100">
        <summary className="cursor-pointer text-[11px] font-extrabold tracking-wider text-slate-500 uppercase">
          Cara bayar
        </summary>
        <ol className="mt-2 list-decimal space-y-1 pl-4">
          <li>Buka ATM / m-banking / internet banking {data.vaBank ?? "bank terkait"}.</li>
          <li>Pilih menu Transfer → Virtual Account / Biller.</li>
          <li>Masukkan nomor Virtual Account di atas (pastikan sesuai).</li>
          <li>Cek nama & jumlah tagihan, lalu konfirmasi pembayaran.</li>
        </ol>
        <p className="mt-2 font-semibold text-slate-500">
          Status pesanan otomatis diperbarui setelah pembayaran diterima.
        </p>
      </details>
    </div>
  );
}
