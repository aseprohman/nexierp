"use client";

/**
 * Tombol portal — varian utama + sekunder + outline + ghost + danger.
 * Primitif murni UI (tanpa wiring bisnis).
 */

import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

type Varian = "utama" | "sekunder" | "outline" | "ghost" | "danger";
type Ukuran = "sm" | "md" | "lg";

const VARIAN: Record<Varian, string> = {
  utama: "bg-brand-600 text-white shadow-sm shadow-brand-600/25 hover:bg-brand-700",
  sekunder: "bg-brand-50 text-brand-700 ring-1 ring-brand-100 hover:bg-brand-100",
  outline: "bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50",
  ghost: "text-slate-600 hover:bg-slate-100",
  danger: "bg-rose-600 text-white hover:bg-rose-700",
};

const UKURAN: Record<Ukuran, string> = {
  sm: "px-3 py-1.5 text-xs",
  md: "px-4 py-2.5 text-sm",
  lg: "px-6 py-3 text-sm",
};

export function Button({
  varian = "utama",
  ukuran = "md",
  memuat = false,
  className,
  children,
  disabled,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  varian?: Varian;
  ukuran?: Ukuran;
  memuat?: boolean;
}) {
  return (
    <button
      {...props}
      disabled={disabled || memuat}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full font-bold transition focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-60",
        VARIAN[varian],
        UKURAN[ukuran],
        className,
      )}
    >
      {memuat ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}
