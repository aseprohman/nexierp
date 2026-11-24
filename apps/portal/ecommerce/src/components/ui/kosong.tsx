"use client";

/**
 * State kosong & kerangka muat — dipakai list/grid saat data absen atau
 * sedang dimuat (tanpa data palsu).
 */

import { PackageOpen } from "lucide-react";

import { cn } from "@/lib/utils";

export function Kosong({
  judul = "Belum ada data",
  pesan,
  className,
}: {
  judul?: string;
  pesan?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-2 py-16 text-center", className)}>
      <span className="grid size-14 place-items-center rounded-2xl bg-slate-100 text-slate-400">
        <PackageOpen className="size-7" aria-hidden />
      </span>
      <p className="text-sm font-extrabold text-slate-700">{judul}</p>
      {pesan ? <p className="max-w-sm text-xs text-slate-500">{pesan}</p> : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-slate-200/70", className)} />;
}
