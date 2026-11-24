"use client";

/**
 * Dialog ringkas portal — overlay + panel tanpa radix (tanpa shadcn penuh).
 * Esc menutup; klik di luar panel TIDAK menutup (modal bebas autoclose —
 * isi form/state tidak hilang; tutup via tombol X atau aksi di dalamnya).
 */

import { useEffect } from "react";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";

export function Dialog({
  terbuka,
  tutup,
  judul,
  className,
  children,
}: {
  terbuka: boolean;
  tutup: () => void;
  judul: string;
  className?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!terbuka) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") tutup();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [terbuka, tutup]);

  if (!terbuka) return null;

  return (
    <div
      className="fixed inset-0 z-100 flex items-end justify-center bg-slate-950/50 p-4 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={judul}
    >
      <div
        className={cn(
          "w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl ring-1 ring-slate-200 sm:p-6",
          className,
        )}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-base font-extrabold text-slate-900">{judul}</h2>
          <button
            type="button"
            onClick={tutup}
            aria-label="Tutup dialog"
            className="grid size-8 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="size-4.5" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
