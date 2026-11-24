"use client";

/** Badge status portal — warna mengikuti varian. Primitif murni UI. */

import { cn } from "@/lib/utils";

type Varian = "netral" | "indigo" | "hijau" | "amber" | "merah" | "biru";

const VARIAN: Record<Varian, string> = {
  netral: "bg-slate-100 text-slate-700 ring-slate-200",
  indigo: "bg-brand-50 text-brand-700 ring-brand-200",
  hijau: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-700 ring-amber-200",
  merah: "bg-rose-50 text-rose-700 ring-rose-200",
  biru: "bg-sky-50 text-sky-700 ring-sky-200",
};

export function Badge({
  varian = "netral",
  className,
  children,
}: {
  varian?: Varian;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1",
        VARIAN[varian],
        className,
      )}
    >
      {children}
    </span>
  );
}
