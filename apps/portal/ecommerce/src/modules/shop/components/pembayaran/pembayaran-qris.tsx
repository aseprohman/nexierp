"use client";

/**
 * Layar pembayaran QRIS (keputusan pemilik 2026-11-19) — kode QR digenerate
 * vendor (qr_string dari pgw_transaksi.detail_vendor via endpoint
 * /pesanan/:nomor/pembayaran) dirender lokal (qrcode.react — tanpa layanan
 * eksternal). Murni tampilan — data via props; status terbayar diurus panel
 * induk (polling 10 dtk).
 */

import { QRCodeSVG } from "qrcode.react";

import { rupiah, tanggal } from "@/lib/format";
import type { EcomPembayaranGatewayView } from "@nexierp/schemas";

export function PembayaranQris({ data }: { data: EcomPembayaranGatewayView }) {
  if (!data.qrString) return null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-extrabold text-slate-900">
          {data.namaChannel ?? "QRIS"}
        </h2>
        <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-extrabold text-brand-700 ring-1 ring-brand-100">
          QRIS
        </span>
      </div>

      {/* Kode QR — scan dengan aplikasi pembayaran mana pun (QRIS) */}
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
        <div className="rounded-2xl bg-white p-3 ring-2 ring-brand-100">
          <QRCodeSVG value={data.qrString} size={196} level="M" aria-label="Kode QR pembayaran QRIS" />
        </div>
        <p className="text-center text-[11px] font-semibold text-slate-500">
          Scan kode QR dengan GoPay / DANA / ShopeePay / m-banking pendukung QRIS.
        </p>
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
      <p className="text-[11px] text-slate-400">
        Status pesanan otomatis diperbarui setelah pembayaran diterima —
        halaman ini memuat ulang otomatis setiap 10 detik.
      </p>
    </div>
  );
}
