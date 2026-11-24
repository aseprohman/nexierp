"use client";

/**
 * Indikator progres checkout 3 langkah (pola mockup). Langkah SELESAI bisa
 * diklik untuk kembali; langkah berikutnya terkunci sampai validasi.
 */

import { Check } from "lucide-react";

import type { LangkahCheckout } from "@/modules/shop/types/checkout-types";

const STEPS: { n: LangkahCheckout; label: string }[] = [
  { n: 1, label: "Alamat" },
  { n: 2, label: "Pengiriman & Ongkir" },
  { n: 3, label: "Konfirmasi & Bayar" },
];

export function CheckoutStepper({
  current,
  onSelect,
}: {
  current: LangkahCheckout;
  /** Klik langkah selesai untuk kembali. */
  onSelect: (step: LangkahCheckout) => void;
}) {
  return (
    <ol className="flex items-start gap-1.5 rounded-2xl bg-white p-3.5 ring-1 ring-slate-200 sm:gap-2.5">
      {STEPS.map((s, i) => {
        const done = s.n < current;
        const active = s.n === current;
        const content = (
          <>
            <span
              className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-black ring-1 transition ${
                done
                  ? "bg-brand-600 text-white ring-brand-600"
                  : active
                    ? "bg-amber-400 text-brand-950 ring-2 ring-amber-300"
                    : "bg-slate-100 text-slate-400 ring-slate-300"
              }`}
            >
              {done ? <Check className="size-4" aria-hidden /> : s.n}
            </span>
            <span className="min-w-0">
              <span className="hidden text-[10px] font-bold tracking-wider text-slate-400 uppercase sm:block">
                Langkah {s.n}
              </span>
              <span
                className={`block truncate text-xs sm:text-[13px] ${
                  active
                    ? "font-black text-slate-900"
                    : done
                      ? "font-bold text-brand-800"
                      : "font-bold text-slate-400"
                }`}
              >
                {s.label}
              </span>
            </span>
          </>
        );
        return (
          <li
            key={s.n}
            className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2.5"
          >
            {done ? (
              <button
                type="button"
                onClick={() => onSelect(s.n)}
                title="Kembali ke langkah ini"
                className="flex min-w-0 cursor-pointer items-center gap-2 rounded-xl px-1 py-0.5 transition hover:bg-brand-50"
              >
                {content}
              </button>
            ) : (
              <div
                aria-current={active ? "step" : undefined}
                className="flex min-w-0 items-center gap-2 px-1 py-0.5"
              >
                {content}
              </div>
            )}
            {i < STEPS.length - 1 ? (
              <span
                aria-hidden
                className={`hidden h-0.5 flex-1 rounded-full sm:block ${
                  s.n < current ? "bg-brand-500" : "bg-slate-200"
                }`}
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
