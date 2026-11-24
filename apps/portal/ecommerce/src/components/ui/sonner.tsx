"use client";

/**
 * Toaster portal — gaya flash message persis `apps/web` (rounded-xl, border-2,
 * shadow-xl, teks putih tebal, durasi panjang + tombol tutup; ikon besar).
 * Warna dasar DIGANTI ke token tema portal (`brand-*` — skala indigo
 * globals.css @theme): sukses = gradient brand indigo tua, gagal = merah tua
 * (semantik), info = brand-800, warning = amber-700. Posisi top-center
 * mengikuti pemasangan lama portal.
 */

import { Toaster as Sonner, type ToasterProps } from "sonner";

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      position="top-center"
      className="toaster group"
      duration={7000}
      closeButton
      toastOptions={{
        classNames: {
          toast:
            "rounded-xl! border-2! border-black/20! shadow-xl! p-3! text-base! text-white! bg-brand-900! [&[data-type=success]]:bg-gradient-to-br! [&[data-type=success]]:from-brand-700! [&[data-type=success]]:via-brand-800! [&[data-type=success]]:to-brand-950! [&[data-type=error]]:bg-gradient-to-br! [&[data-type=error]]:from-red-800! [&[data-type=error]]:to-red-950! [&[data-type=info]]:bg-brand-800! [&[data-type=warning]]:bg-amber-700! [&_[data-icon]]:size-[25px]! [&_[data-icon]_svg]:size-full! [&_[data-icon]]:text-white!",
          title: "text-base! font-bold! text-white!",
          description: "text-sm! font-medium! text-white/90!",
          closeButton:
            "bg-brand-900! text-white! border-white/30! [&_svg]:!fill-white [&_svg]:!stroke-white",
        },
      }}
      style={
        {
          "--normal-bg": "#ffffff",
          "--normal-text": "#0f172a",
          "--normal-border": "#e2e8f0",
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
