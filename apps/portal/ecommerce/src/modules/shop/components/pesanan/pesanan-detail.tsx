"use client";

/**
 * Detail pesanan member — header status, item, alamat, resi/tracking,
 * timeline, dan AKSI (batal / konfirmasi terima / ajukan refund / tulis
 * ulasan). Aksi via hook pesanan-aksi; dialog alasan lokal di sini.
 */

import { Fragment, useState } from "react";
import Link from "next/link";
import { ExternalLink, MessageSquareQuote, RefreshCw, Star, Truck, Undo2, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Kosong, Skeleton } from "@/components/ui/kosong";
import { StatusBayarBadge, StatusPesananBadge } from "@/modules/shop/components/pesanan/status-badge";
import { TimelinePesanan } from "@/modules/shop/components/pesanan/timeline-pesanan";
import { FormReview } from "@/modules/shop/components/produk/form-review";
import { usePesananDetail } from "@/modules/shop/hooks/pesanan-hooks";
import { usePesananAksi } from "@/modules/shop/hooks/pesanan-aksi-hooks";
import { rupiah, tanggal } from "@/lib/format";
import type { EcomPesananItemView } from "@nexierp/schemas";

export function PesananDetail({ nomor }: { nomor: string }) {
  // Auto-reload status per 10 dtk SELAMA menunggu pembayaran (di dalam hook)
  // — status TERBAYAR (webhook M52 gateway / verifikasi transfer) tampil sendiri.
  const { pesanan, riwayat, ulasan, status, gagal, muat } = usePesananDetail(nomor);
  const aksi = usePesananAksi();

  const [batalTerbuka, setBatalTerbuka] = useState(false);
  const [alasanBatal, setAlasanBatal] = useState("");
  const [refundTerbuka, setRefundTerbuka] = useState(false);
  const [alasanRefund, setAlasanRefund] = useState("");
  const [reviewItem, setReviewItem] = useState<EcomPesananItemView | null>(null);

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

  const bisaBatal = pesanan.status === "MENUNGGU_PEMBAYARAN";
  const bisaTerima = pesanan.status === "DIKIRIM";
  const bisaRefund =
    (pesanan.status === "DIBAYAR" || pesanan.status === "DIPROSES" || pesanan.status === "DIKIRIM" || pesanan.status === "SELESAI") &&
    pesanan.statusBayar === "TERBAYAR";
  const bisaReview = pesanan.status === "SELESAI" && pesanan.statusBayar === "TERBAYAR";

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        {/* Header */}
        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold tracking-wider text-slate-400 uppercase">
                Nomor pesanan
              </p>
              <p className="font-mono text-lg font-black text-slate-900">{pesanan.nomor}</p>
              <p className="mt-1 text-xs text-slate-400">Dibuat {tanggal(pesanan.createdAt, true)}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusPesananBadge status={pesanan.status} />
              <StatusBayarBadge status={pesanan.statusBayar} />
            </div>
          </div>

          {/* Aksi */}
          <div className="mt-4 flex flex-wrap gap-2">
            {bisaBatal ? (
              <Button
                varian="outline"
                ukuran="sm"
                onClick={() => setBatalTerbuka(true)}
                className="text-rose-600 ring-rose-200 hover:bg-rose-50"
              >
                <XCircle className="size-4" aria-hidden /> Batalkan pesanan
              </Button>
            ) : null}
            {bisaTerima ? (
              <Button
                ukuran="sm"
                memuat={aksi.sedangProses}
                onClick={() =>
                  void aksi
                    .konfirmasiTerima(pesanan.nomor, pesanan.version)
                    .then((ok) => aksi.selesai(ok, muat))
                }
              >
                <Truck className="size-4" aria-hidden /> Konfirmasi diterima
              </Button>
            ) : null}
            {bisaRefund ? (
              <Button
                varian="outline"
                ukuran="sm"
                onClick={() => setRefundTerbuka(true)}
                className="text-amber-700 ring-amber-200 hover:bg-amber-50"
              >
                <Undo2 className="size-4" aria-hidden /> Ajukan refund
              </Button>
            ) : null}
            <Button varian="ghost" ukuran="sm" onClick={muat} memuat={status === "memuat"}>
              <RefreshCw className="size-3.5" aria-hidden /> Muat ulang
            </Button>
          </div>

          {/* Batal / refund info */}
          {pesanan.alasanBatal ? (
            <p className="mt-3 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700 ring-1 ring-rose-100">
              Dibatalkan: {pesanan.alasanBatal}
            </p>
          ) : null}
          {pesanan.nilaiRefund ? (
            <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-800 ring-1 ring-amber-100">
              Nilai refund: {rupiah(pesanan.nilaiRefund)}
            </p>
          ) : null}
        </section>

        {/* Resi / tracking */}
        {pesanan.resi ? (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">Nomor resi</h2>
              <p className="mt-1 font-mono text-sm font-black text-brand-700">{pesanan.resi}</p>
              {pesanan.sumberResi ? (
                <p className="text-[11px] text-slate-400">Sumber: {pesanan.sumberResi}</p>
              ) : null}
            </div>
            {pesanan.trackingLink ? (
              <a href={pesanan.trackingLink} target="_blank" rel="noopener noreferrer">
                <Button varian="sekunder" ukuran="sm">
                  <ExternalLink className="size-3.5" aria-hidden /> Lacak pengiriman
                </Button>
              </a>
            ) : null}
          </section>
        ) : null}

        {/* Item */}
        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <h2 className="mb-2 text-sm font-extrabold text-slate-900">Item pesanan</h2>
          <ul className="divide-y divide-slate-100">
            {pesanan.items.map((i) => (
              <Fragment key={i.id}>
              <li className="flex items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-slate-900">
                    {i.slug ? (
                      <Link href={`/produk/${encodeURIComponent(i.slug)}`} className="hover:text-brand-700">
                        {i.judul}
                      </Link>
                    ) : (
                      i.judul
                    )}
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    {i.qty} × {rupiah(i.hargaSatuan)}
                    {i.varianLabel ? ` · ${i.varianLabel}` : ""}
                  </span>
                </span>
                <span className="text-sm font-extrabold text-slate-900">{rupiah(i.subtotal)}</span>
                {bisaReview && i.slug && i.sudahDiulas ? (
                  <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-500">
                    Sudah diulas
                  </span>
                ) : bisaReview && i.slug ? (
                  <Button
                    varian="sekunder"
                    ukuran="sm"
                    onClick={() => setReviewItem(i)}
                    className="shrink-0"
                  >
                    <MessageSquareQuote className="size-3.5" aria-hidden /> Ulas
                  </Button>
                ) : null}
              </li>
              {/* Kartu ulasan milik item ini (list baca — permintaan pemilik):
                  tampil persis di bawah baris produk yang sudah diulas. */}
              {ulasan
                .filter((u) => i.slug != null && u.slug === i.slug)
                .map((u) => (
                  <li key={`ulas-${u.id}`} className="rounded-xl bg-amber-50/60 p-3 ring-1 ring-amber-100">
                    <div className="flex items-center gap-1.5">
                      {Array.from({ length: 5 }).map((_, b) => (
                        <Star
                          key={b}
                          className={`size-3.5 ${b < u.rating ? "fill-amber-400 text-amber-400" : "text-slate-300"}`}
                          aria-hidden
                        />
                      ))}
                      <span className="ml-1 text-[11px] font-bold text-slate-400">
                        {tanggal(u.createdAt)}
                      </span>
                    </div>
                    {u.isi ? (
                      <p className="mt-1 text-[13px] leading-snug text-slate-700">{u.isi}</p>
                    ) : null}
                    {u.balasan ? (
                      <p className="mt-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[12px] text-slate-600 ring-1 ring-slate-100">
                        <span className="font-bold text-brand-700">Balasan penjual: </span>
                        {u.balasan}
                      </p>
                    ) : null}
                  </li>
                ))}
              </Fragment>
            ))}
          </ul>
          <dl className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-500">Subtotal</dt>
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
                <dt className="text-emerald-600">Poin ({pesanan.poinDitukar})</dt>
                <dd className="font-bold text-emerald-600">- {rupiah(pesanan.poinDitukar)}</dd>
              </div>
            ) : null}
            <div className="flex justify-between border-t border-slate-100 pt-2 text-base">
              <dt className="font-extrabold">Total</dt>
              <dd className="font-black text-brand-700">{rupiah(pesanan.nilaiTotal)}</dd>
            </div>
          </dl>
        </section>

        {/* Timeline */}
        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <h2 className="mb-3 text-sm font-extrabold text-slate-900">Riwayat pesanan</h2>
          <TimelinePesanan riwayat={riwayat} />
        </section>
      </div>

      {/* Samping */}
      <aside className="space-y-4 lg:sticky lg:top-36 lg:self-start">
        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 text-sm">
          <h2 className="mb-3 text-sm font-extrabold text-slate-900">Penerima</h2>
          <p className="font-bold text-slate-900">{pesanan.namaPembeli ?? "—"}</p>
          <p className="text-xs text-slate-500">{pesanan.telepon ?? "—"}</p>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            {pesanan.alamatKirim ?? "—"}
            {pesanan.kodePosKirim ? ` (${pesanan.kodePosKirim})` : ""}
          </p>
        </section>

        {pesanan.metodeBayar === "GATEWAY" && pesanan.status === "MENUNGGU_PEMBAYARAN" ? (
          <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <h2 className="mb-3 text-sm font-extrabold text-slate-900">Pembayaran</h2>
            <a href={`/pembayaran/${encodeURIComponent(pesanan.nomor)}`}>
              <Button ukuran="lg" className="w-full">
                <ExternalLink className="size-4" aria-hidden /> Lanjutkan pembayaran (Virtual Account / QRIS)
              </Button>
            </a>
            <p className="mt-2 text-[11px] text-slate-400">
              Status halaman ini diperbarui otomatis per 10 detik selama menunggu pembayaran.
            </p>
          </section>
        ) : null}

        {pesanan.metodeBayar === "TRANSFER_MANUAL" && pesanan.status === "MENUNGGU_PEMBAYARAN" ? (
          <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <h2 className="mb-3 text-sm font-extrabold text-slate-900">Pembayaran</h2>
            {pesanan.buktiUrl ? (
              <p className="text-xs font-bold text-emerald-700">
                Bukti terkirim — menunggu verifikasi.
              </p>
            ) : (
              <Link
                href={`/pembayaran/${encodeURIComponent(pesanan.nomor)}`}
                className="text-sm font-bold text-brand-700 hover:underline"
              >
                Unggah bukti transfer →
              </Link>
            )}
          </section>
        ) : null}
      </aside>

      {/* Dialog batal */}
      <Dialog terbuka={batalTerbuka} tutup={() => setBatalTerbuka(false)} judul="Batalkan pesanan">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void aksi
              .batal(pesanan.nomor, pesanan.version, alasanBatal.trim())
              .then((ok) => {
                if (ok) {
                  setBatalTerbuka(false);
                  setAlasanBatal("");
                  muat();
                }
              });
          }}
        >
          <p className="text-xs text-slate-500">
            Pesanan hanya bisa dibatalkan saat menunggu pembayaran. Alasan wajib
            diisi (ECOM-BR04).
          </p>
          <Textarea
            value={alasanBatal}
            onChange={(e) => setAlasanBatal(e.target.value)}
            rows={3}
            maxLength={300}
            placeholder="Alasan pembatalan"
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" varian="outline" onClick={() => setBatalTerbuka(false)}>
              Batal
            </Button>
            <Button type="submit" varian="danger" memuat={aksi.sedangProses} disabled={!alasanBatal.trim()}>
              Ya, batalkan
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Dialog refund */}
      <Dialog terbuka={refundTerbuka} tutup={() => setRefundTerbuka(false)} judul="Ajukan refund">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void aksi
              .refund(pesanan.nomor, alasanRefund.trim(), null)
              .then((ok) => {
                if (ok) {
                  setRefundTerbuka(false);
                  setAlasanRefund("");
                  muat();
                }
              });
          }}
        >
          <Input
            value={alasanRefund}
            onChange={(e) => setAlasanRefund(e.target.value)}
            placeholder="Alasan refund"
            maxLength={300}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" varian="outline" onClick={() => setRefundTerbuka(false)}>
              Batal
            </Button>
            <Button type="submit" memuat={aksi.sedangProses} disabled={!alasanRefund.trim()}>
              Kirim pengajuan
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Dialog review */}
      {reviewItem?.slug ? (
        <FormReview
          nomorPesanan={pesanan.nomor}
          slugProduk={reviewItem.slug}
          produkJudul={reviewItem.judul}
          terbuka={reviewItem != null}
          tutup={() => setReviewItem(null)}
          onSelesai={muat}
        />
      ) : null}
    </div>
  );
}
