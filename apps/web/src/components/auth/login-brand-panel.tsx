"use client";

import { motion } from "framer-motion";
import { Check } from "@/components/icons";
import { BrandMark } from "@/components/brand-logo";
import { LoginModuleShowcase } from "@/components/auth/login-module-showcase";

/** Daftar keunggulan yang ditampilkan pada panel kiri. */
const KEUNGGULAN = [
  "TERINTEGRASI",
  "SATU DATA",
  "SATU KEPUTUSAN",
  "MUDAH DIGUNAKAN",
];

/**
 * Panel kiri halaman login — branding, headline, showcase modul & keunggulan.
 * Spasi vertikal dirampingkan agar grid showcase dua baris (lebih tinggi) tetap
 * muat tanpa terpotong pada tinggi layar sempit.
 */
export function LoginBrandPanel() {
  return (
    <div className="relative hidden overflow-hidden bg-gradient-to-br from-blue-600 via-blue-500 to-indigo-600 lg:flex lg:w-[46%] lg:flex-col lg:justify-between xl:w-[52%]">
      <div className="absolute -top-24 -left-24 size-96 rounded-full bg-white/10 blur-2xl" />
      <div className="absolute right-0 bottom-0 size-[28rem] translate-x-1/3 translate-y-1/3 rounded-full bg-white/10 blur-3xl" />

      <motion.div
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="relative z-10 px-10 pt-8"
      >
        {/* Branding aplikasi — logo besar + wordmark dua warna menyatu */}
        <div className="flex items-center gap-4">
          <span className="flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-white to-sky-200 p-2 shadow-xl ring-1 ring-white/40">
            <BrandMark className="size-full drop-shadow" />
          </span>
          <span className="flex flex-col leading-tight">
            <span
              aria-label="NexiERP"
              className="text-[42px] leading-none font-extrabold tracking-tight text-white"
            >
              <span aria-hidden>
                Nexi<span className="text-sky-300">ERP</span>
              </span>
            </span>
            <span className="-mt-1 text-lg font-medium tracking-wide text-white">
              Integrated Business Suite
            </span>
          </span>
        </div>
      </motion.div>

      <div className="relative z-10 px-10">
        <motion.h1
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.1 }}
          className="max-w-md text-3xl leading-tight font-medium tracking-tight text-white xl:text-4xl"
        >
          Satu platform untuk seluruh operasi bisnis Anda.
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.2 }}
          className="mt-3 max-w-md text-sm leading-relaxed text-blue-100"
        >
          Optimasi bisnis anda dengan solusi terintegrasi untuk menunjang
          operasional perusahaan setiap hari tanpa ribet.
        </motion.p>

        {/* Showcase modul ERP — slideshow maksimal 6 box per slide, 3 box per baris */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.3 }}
          className="mt-6"
        >
          <LoginModuleShowcase />
        </motion.div>

        {/* Keunggulan — satu baris inline (wrap pengaman di layar sempit) */}
        <motion.div
          initial="hidden"
          animate="visible"
          variants={{
            visible: {
              transition: { staggerChildren: 0.12, delayChildren: 0.7 },
            },
          }}
          className="mt-8 flex flex-wrap items-center gap-3"
        >
          {KEUNGGULAN.map((label) => (
            <motion.span
              key={label}
              variants={{
                hidden: { opacity: 0, y: 12 },
                visible: { opacity: 1, y: 0 },
              }}
              transition={{ duration: 0.35 }}
              className="flex items-center gap-2 rounded-full border border-white/25 bg-white/10 py-1 pr-3.5 pl-1 backdrop-blur"
            >
              <span className="flex size-5 items-center justify-center rounded-full bg-emerald-400 text-blue-950 shadow-sm">
                <Check className="size-3" strokeWidth={3} />
              </span>
              <span className="text-[11px] font-semibold tracking-wide text-white">
                {label}
              </span>
            </motion.span>
          ))}
        </motion.div>
      </div>

      <div className="relative z-10 flex items-center justify-center px-10 py-6">
        <p className="text-xs text-blue-200">© 2026 Cematech Multi Solusi</p>
      </div>
    </div>
  );
}
