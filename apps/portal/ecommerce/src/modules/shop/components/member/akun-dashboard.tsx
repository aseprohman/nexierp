"use client";

/**
 * Dashboard member — ringkasan pesanan terbaru, kartu poin, quick links.
 * Data via hooks (member + pesanan list).
 */

import Link from "next/link";
import { ArrowRight, Package, Wallet } from "lucide-react";

import { Kosong } from "@/components/ui/kosong";
import { StatusPesananBadge } from "@/modules/shop/components/pesanan/status-badge";
import { useMember } from "@/modules/shop/hooks/member-hooks";
import { usePesananList } from "@/modules/shop/hooks/pesanan-hooks";
import { rupiah, tanggal } from "@/lib/format";

export function AkunDashboard() {
  const { member } = useMember();
  const { data: pesanan, status, gagal } = usePesananList(1);
  const terbaru = pesanan.slice(0, 4);

  return (
    <div className="space-y-5">
      {/* Kartu ringkas */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
          <p className="flex items-center gap-1.5 text-xs font-bold text-slate-400 uppercase">
            <Wallet className="size-4 text-brand-600" aria-hidden /> Saldo poin
          </p>
          <p className="mt-1 text-2xl font-black text-brand-700">{member?.saldoPoin ?? 0}</p>
          <Link href="/akun/poin" className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline">
            Lihat ledger <ArrowRight className="size-3" aria-hidden />
          </Link>
        </div>
        <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
          <p className="flex items-center gap-1.5 text-xs font-bold text-slate-400 uppercase">
            <Package className="size-4 text-brand-600" aria-hidden /> Total pesanan
          </p>
          <p className="mt-1 text-2xl font-black text-slate-900">{gagal ? "—" : pesanan.length}</p>
          <Link href="/akun/pesanan" className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline">
            Semua pesanan <ArrowRight className="size-3" aria-hidden />
          </Link>
        </div>
        <div className="rounded-2xl bg-brand-950 p-4 text-white">
          <p className="text-xs font-bold text-white/60 uppercase">Status member</p>
          <p className="mt-1 text-2xl font-black text-amber-300">
            {member?.status === "AKTIF" ? "Aktif" : "—"}
          </p>
          <p className="mt-1 text-[11px] text-white/60">
            Kumpulkan poin dari setiap transaksi selesai.
          </p>
        </div>
      </div>

      {/* Pesanan terbaru */}
      <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-slate-900">Pesanan terbaru</h2>
          <Link href="/akun/pesanan" className="text-xs font-bold text-brand-700 hover:underline">
            Lihat semua →
          </Link>
        </div>
        {status !== "siap" ? (
          <p className="py-6 text-center text-sm text-slate-400">Memuat…</p>
        ) : terbaru.length === 0 ? (
          <Kosong judul="Belum ada pesanan" pesan="Mulai belanja dan pesananmu tampil di sini." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {terbaru.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                <Link
                  href={`/akun/pesanan/${encodeURIComponent(p.nomor)}`}
                  className="min-w-0 flex-1"
                >
                  <span className="font-mono text-sm font-black text-slate-900 hover:text-brand-700">
                    {p.nomor}
                  </span>
                  <span className="block text-[11px] text-slate-400">
                    {tanggal(p.createdAt, true)} · {rupiah(p.nilaiTotal)}
                  </span>
                </Link>
                <StatusPesananBadge status={p.status} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
