"use client";

/**
 * Grid daftar pesanan (list member) — kartu ringkas per pesanan dengan
 * status, total, dan CTA detail. Data via props.
 */

import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { Kosong, Skeleton } from "@/components/ui/kosong";
import { StatusPesananBadge } from "@/modules/shop/components/pesanan/status-badge";
import { rupiah, tanggal } from "@/lib/format";
import type { EcomPesananWebView } from "@nexierp/schemas";

export function PesananGrid({
  pesanan,
  memuat = false,
}: {
  pesanan: EcomPesananWebView[];
  memuat?: boolean;
}) {
  if (memuat) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </div>
    );
  }

  if (pesanan.length === 0) {
    return (
      <Kosong
        judul="Belum ada pesanan"
        pesan="Pesanan yang Anda buat akan tampil di sini — mulai dari katalog."
      />
    );
  }

  return (
    <ul className="space-y-3">
      {pesanan.map((p) => (
        <li key={p.id}>
          <Link
            href={`/akun/pesanan/${encodeURIComponent(p.nomor)}`}
            className="group flex flex-wrap items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200 transition hover:ring-brand-300 hover:shadow-sm"
          >
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-black text-slate-900">
                  {p.nomor}
                </span>
                <StatusPesananBadge status={p.status} />
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {tanggal(p.createdAt, true)} · {p.items.length} jenis produk
                {p.resi ? ` · resi ${p.resi}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <p className="text-base font-black text-brand-700">{rupiah(p.nilaiTotal)}</p>
              <ChevronRight
                className="size-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand-600"
                aria-hidden
              />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
