"use client";

/**
 * Panel halaman pembayaran (status MENUNGGU_PEMBAYARAN, pola mockup):
 *  - hitung mundur kedaluwarsaBayarAt (CFG-ECOM-13);
 *  - GATEWAY + urlBayar → tombol "Bayar sekarang" (halaman vendor);
 *  - TRANSFER_MANUAL → instruksi transfer + form unggah bukti
 *    (buktiFileId via media library core, POST /system/files) + referensi bank;
 *  - timeline riwayat; refresh status manual & saat mundur habis.
 * Status lain → arahkan ke detail pesanan.
 */

import { useState } from "react";
import { CheckCircle2, ExternalLink, Landmark, RefreshCw, Upload } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kosong, Skeleton } from "@/components/ui/kosong";
import { HitungMundur } from "@/modules/shop/components/pembayaran/hitung-mundur";
import { PembayaranQris } from "@/modules/shop/components/pembayaran/pembayaran-qris";
import { PembayaranVa } from "@/modules/shop/components/pembayaran/pembayaran-va";
import { StatusPesananBadge } from "@/modules/shop/components/pesanan/status-badge";
import { TimelinePesanan } from "@/modules/shop/components/pesanan/timeline-pesanan";
import { usePesananAksi } from "@/modules/shop/hooks/pesanan-aksi-hooks";
import { usePembayaranGateway, usePesananDetail } from "@/modules/shop/hooks/pesanan-hooks";
import { rupiah, tanggal } from "@/lib/format";
import type { EcomPesananWebView } from "@nexierp/schemas";

export function PembayaranPanel({
  nomor,
  awal,
}: {
  nomor: string;
  /** Detail server-side (boleh null — client fetch ulang). */
  awal: EcomPesananWebView | null;
}) {
  const { pesanan, riwayat, status, gagal, muat } = usePesananDetail(nomor, awal);
  const { kirimBukti, sedangProses } = usePesananAksi();
  // Layar VA/QRIS GATEWAY — polling 10 dtk selama menunggu pembayaran
  // (status TERBAYAR dari webhook M52 tampil sendiri).
  const gateway = usePembayaranGateway(
    nomor,
    pesanan?.status === "MENUNGGU_PEMBAYARAN" && pesanan.metodeBayar === "GATEWAY",
  );

  const [file, setFile] = useState<File | null>(null);
  const [referensiBank, setReferensiBank] = useState("");
  const [buktiTerkirim, setBuktiTerkirim] = useState(false);

  if (status !== "siap" && !pesanan) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (gagal || !pesanan) {
    return <Kosong judul="Pesanan tidak ditemukan" pesan={gagal ?? undefined} />;
  }

  const menunggu = pesanan.status === "MENUNGGU_PEMBAYARAN";
  const transfer = pesanan.metodeBayar === "TRANSFER_MANUAL";

  const kirim = async () => {
    if (!file) return;
    const ok = await kirimBukti(nomor, file, referensiBank.trim() || null);
    if (ok) {
      setBuktiTerkirim(true);
      setFile(null);
      muat();
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        {/* Header status */}
        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold tracking-wider text-slate-400 uppercase">
                Nomor pesanan
              </p>
              <p className="font-mono text-lg font-black text-slate-900">{pesanan.nomor}</p>
            </div>
            <div className="flex items-center gap-2">
              <StatusPesananBadge status={pesanan.status} />
              {menunggu ? (
                <HitungMundur kedaluwarsaAt={pesanan.kedaluwarsaBayarAt} berakhir={muat} />
              ) : null}
            </div>
          </div>

          {menunggu ? (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-800 ring-1 ring-amber-100">
              <Landmark className="mt-0.5 size-4 shrink-0" aria-hidden />
              {transfer
                ? "Transfer sesuai jumlah tagihan ke rekening penjual (lihat instruksi pada konfirmasi pesanan/email), lalu unggah bukti di sini."
                : "Selesaikan pembayaran sebelum waktu habis — status halaman ini memuat ulang otomatis."}
            </p>
          ) : (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-100">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
              Pesanan sudah tidak menunggu pembayaran — lihat detail pesanan untuk status terkini.
            </p>
          )}
        </section>

        {/* Tagihan */}
        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <h2 className="text-sm font-extrabold text-slate-900">Tagihan</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-500">Nilai subtotal</dt>
              <dd className="font-bold">{rupiah(pesanan.nilaiSubtotal)}</dd>
            </div>
            {pesanan.diskonKupon > 0 ? (
              <div className="flex justify-between">
                <dt className="text-slate-500">Diskon kupon</dt>
                <dd className="font-bold text-rose-600">- {rupiah(pesanan.diskonKupon)}</dd>
              </div>
            ) : null}
            <div className="flex justify-between">
              <dt className="text-slate-500">Ongkir</dt>
              <dd className="font-bold">{rupiah(pesanan.ongkir)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Biaya layanan</dt>
              <dd className="font-bold">{rupiah(pesanan.biayaLayanan)}</dd>
            </div>
            {pesanan.poinDitukar > 0 ? (
              <div className="flex justify-between">
                <dt className="text-emerald-600">Poin ditukar ({pesanan.poinDitukar} poin)</dt>
                <dd className="font-bold text-emerald-600">
                  - {rupiah(pesanan.poinDitukar)}
                </dd>
              </div>
            ) : null}
            <div className="flex justify-between border-t border-slate-100 pt-2 text-base">
              <dt className="font-extrabold">Total tagihan</dt>
              <dd className="font-black text-brand-700">
                {rupiah(pesanan.nilaiTotal + pesanan.biayaLayanan)}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-[11px] text-slate-400">
            Metode: {transfer ? "Transfer Manual" : (gateway.data?.namaChannel ?? "Bayar Online")} · dibuat{" "}
            {tanggal(pesanan.createdAt, true)}
          </p>
        </section>

        {/* Aksi bayar */}
        {menunggu ? (
          <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            {transfer ? (
              <>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Unggah bukti transfer
                </h2>
                {pesanan.buktiUrl ? (
                  <p className="mt-2 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs font-bold text-emerald-700 ring-1 ring-emerald-100">
                    <CheckCircle2 className="size-4" aria-hidden /> Bukti sudah
                    terkirim — menunggu verifikasi penjual.
                  </p>
                ) : buktiTerkirim ? (
                  <p className="mt-2 rounded-xl bg-emerald-50 p-3 text-xs font-bold text-emerald-700 ring-1 ring-emerald-100">
                    Bukti terkirim di sesi ini — menunggu verifikasi. Muat ulang
                    bila status sudah diperbarui.
                  </p>
                ) : (
                  <div className="mt-3 space-y-3">
                    <label className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-slate-300 p-4 transition hover:border-brand-400 hover:bg-brand-50/50">
                      <Upload className="size-5 shrink-0 text-brand-600" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-slate-700">
                          {file ? file.name : "Pilih foto bukti transfer"}
                        </span>
                        <span className="block text-[11px] text-slate-400">
                          Gambar/PDF · maks 8 MB
                        </span>
                      </span>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        className="hidden"
                        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                      />
                    </label>
                    <div>
                      <label htmlFor="ref-bank" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
                        Referensi bank (opsional)
                      </label>
                      <Input
                        id="ref-bank"
                        value={referensiBank}
                        onChange={(e) => setReferensiBank(e.target.value)}
                        placeholder="mis. BCA a/n Budi — 10.000"
                        maxLength={150}
                      />
                    </div>
                    <Button
                      onClick={() => void kirim()}
                      memuat={sedangProses}
                      disabled={!file}
                      className="w-full"
                    >
                      Kirim bukti
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-3">
                {gateway.data ? (
                  gateway.data.jenis === "VA" ? (
                    <PembayaranVa data={gateway.data} />
                  ) : gateway.data.jenis === "QRIS" ? (
                    <PembayaranQris data={gateway.data} />
                  ) : gateway.data.jenis === "SNAP" && gateway.data.urlBayar ? (
                    <div className="space-y-3">
                      <a href={gateway.data.urlBayar} target="_blank" rel="noopener noreferrer">
                        <Button ukuran="lg" className="w-full">
                          <ExternalLink className="size-4" aria-hidden /> Bayar sekarang
                        </Button>
                      </a>
                      <p className="text-[11px] text-slate-400">
                        Status otomatis diperbarui setelah pembayaran diterima.
                      </p>
                    </div>
                  ) : (
                    <p className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-800 ring-1 ring-amber-100">
                      Sesi pembayaran tidak aktif — pesanan tetap bisa dibayar:
                      pilih "Bayar lagi" pada detail pesanan untuk membuat tagihan baru.
                    </p>
                  )
                ) : gateway.gagal ? (
                  <p className="rounded-xl bg-slate-50 p-3 text-xs font-semibold text-slate-500 ring-1 ring-slate-100">
                    {gateway.gagal} — muat ulang bila baru membuat pesanan.
                  </p>
                ) : (
                  <Skeleton className="h-32 w-full" />
                )}
              </div>
            )}
          </section>
        ) : null}

        {/* Timeline */}
        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-900">Riwayat pesanan</h2>
            <Button varian="ghost" ukuran="sm" onClick={muat} memuat={status === "memuat"}>
              <RefreshCw className="size-3.5" aria-hidden /> Muat ulang
            </Button>
          </div>
          <TimelinePesanan riwayat={riwayat} />
        </section>
      </div>

      {/* Samping: ringkas */}
      <aside className="space-y-4 lg:sticky lg:top-36 lg:self-start">
        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <h2 className="mb-3 text-sm font-extrabold text-slate-900">Barang Pesanan</h2>
          <ul className="divide-y divide-slate-100">
            {pesanan.items.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-bold text-slate-900">{i.judul}</span>
                  <span className="block text-[11px] text-slate-500">
                    {i.qty} × {rupiah(i.hargaSatuan)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 text-sm">
          <h2 className="mb-3 text-sm font-extrabold text-slate-900">Alamat Pengiriman</h2>
          <p className="font-bold text-slate-900">{pesanan.namaPembeli ?? "—"}</p>
          <p className="text-xs text-slate-500">{pesanan.telepon ?? "—"}</p>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">{pesanan.alamatKirim ?? "—"}</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            {[pesanan.kelurahanKirim, pesanan.kecamatanKirim, pesanan.kotaKirim, pesanan.provinsiKirim]
              .filter(Boolean)
              .join(", ") || "—"}
            {pesanan.kodePosKirim ? ` ${pesanan.kodePosKirim}` : ""}
          </p>
          {pesanan.opsiKirim ? (
            <Badge varian="indigo" className="mt-3">
              Opsi kirim terpilih tersimpan
            </Badge>
          ) : null}
        </section>
      </aside>
    </div>
  );
}
