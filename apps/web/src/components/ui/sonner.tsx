"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "light" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      // Flash message menonjol: kotak gelap, teks putih tebal, durasi panjang
      // + tombol tutup. Warna per tipe: hijau tua sukses, merah tua gagal.
      duration={7000}
      closeButton
      toastOptions={{
        classNames: {
          toast:
            "rounded-xl! border-2! border-black/20! shadow-xl! p-3! text-base! text-white! bg-slate-900! [&[data-type=success]]:bg-gradient-to-br! [&[data-type=success]]:from-slate-600! [&[data-type=success]]:via-slate-800! [&[data-type=success]]:to-slate-950! [&[data-type=error]]:bg-gradient-to-br! [&[data-type=error]]:from-red-800! [&[data-type=error]]:to-red-950! [&[data-type=info]]:bg-slate-800! [&[data-type=warning]]:bg-amber-700! [&_[data-icon]]:size-[25px]! [&_[data-icon]_svg]:size-full! [&_[data-icon]]:text-white!",
          title: "text-base! font-bold! text-white!",
          description: "text-sm! font-medium! text-white/90!",
          closeButton:
            "bg-slate-900! text-white! border-white/30! [&_svg]:!fill-white [&_svg]:!stroke-white",
        },
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
