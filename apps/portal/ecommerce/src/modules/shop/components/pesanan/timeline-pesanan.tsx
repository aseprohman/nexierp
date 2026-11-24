/**
 * Timeline riwayat pesanan (EcomPesananRiwayatView append-only) — garis
 * waktu vertikal dengan label kejadian Indonesia dari schemas.
 */

import { CheckCircle2, CircleDot } from "lucide-react";

import { tanggal } from "@/lib/format";
import type { EcomPesananRiwayatView } from "@nexierp/schemas";

export function TimelinePesanan({ riwayat }: { riwayat: EcomPesananRiwayatView[] }) {
  if (riwayat.length === 0) {
    return <p className="text-xs text-slate-400">Belum ada riwayat.</p>;
  }

  return (
    <ol className="space-y-0">
      {riwayat.map((r, i) => {
        const terakhir = i === riwayat.length - 1;
        return (
          <li key={r.id} className="relative flex gap-3 pb-5 last:pb-0">
            {/* Garis */}
            {i < riwayat.length - 1 ? (
              <span
                aria-hidden
                className="absolute top-6 left-[11px] h-[calc(100%-1rem)] w-0.5 bg-slate-200"
              />
            ) : null}
            <span
              className={`relative z-10 grid size-6 shrink-0 place-items-center rounded-full ${
                terakhir
                  ? "bg-brand-600 text-white"
                  : "bg-slate-100 text-slate-400"
              }`}
            >
              {terakhir ? (
                <CheckCircle2 className="size-3.5" aria-hidden />
              ) : (
                <CircleDot className="size-3" aria-hidden />
              )}
            </span>
            <div className="min-w-0 pt-0.5">
              <p className={`text-sm font-extrabold ${terakhir ? "text-slate-900" : "text-slate-600"}`}>
                {r.label}
              </p>
              <p className="text-[11px] text-slate-400">
                {tanggal(r.waktu, true)}
                {r.aktor ? ` · oleh ${r.aktor}` : ""}
              </p>
              {r.catatan ? (
                <p className="mt-0.5 text-xs text-slate-500">{r.catatan}</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
