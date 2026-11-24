"use client";

/**
 * Panel daftar pesanan member — pakai hook usePesananList (data) +
 * PesananGrid (UI) + navigasi halaman sederhana.
 */

import { useState } from "react";

import { PesananGrid } from "@/modules/shop/components/pesanan/pesanan-grid";
import { usePesananList } from "@/modules/shop/hooks/pesanan-hooks";

export function PesananListPanel() {
  const [page, setPage] = useState(1);
  const { data, status, gagal } = usePesananList(page);

  return (
    <div className="space-y-4">
      <PesananGrid pesanan={data} memuat={status !== "siap"} />

      {gagal ? (
        <p className="rounded-xl bg-rose-50 p-3 text-center text-xs font-bold text-rose-700 ring-1 ring-rose-200">
          {gagal}
        </p>
      ) : null}

      {/* Navigasi halaman sederhana — total halaman tak diekspos kontrak list
          ringkas portal; tombol lanjut sembunyi bila halaman kosong. */}
      <div className="flex items-center justify-center gap-2">
        {page > 1 ? (
          <button
            type="button"
            onClick={() => setPage((p) => p - 1)}
            className="rounded-full bg-white px-4 py-2 text-xs font-bold text-slate-600 ring-1 ring-slate-200 transition hover:ring-brand-300"
          >
            ← Sebelumnya
          </button>
        ) : null}
        <span className="text-xs font-bold text-slate-500">Halaman {page}</span>
        {data.length > 0 ? (
          <button
            type="button"
            onClick={() => setPage((p) => p + 1)}
            className="rounded-full bg-white px-4 py-2 text-xs font-bold text-slate-600 ring-1 ring-slate-200 transition hover:ring-brand-300"
          >
            Berikutnya →
          </button>
        ) : null}
      </div>
    </div>
  );
}
