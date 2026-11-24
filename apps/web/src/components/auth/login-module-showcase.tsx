"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ERP_MODULES, topFeatures, type ErpModule } from "@/config/modules";
import { cn } from "@/lib/utils";

/** Jumlah box per slide — MAKSIMAL 6 (3 kolom × 2 baris) & interval rotasi (ms). */
const PER_SLIDE = 6;
const ROTATE_MS = 5000;
/** Seed awal PRNG — konstanta (bukan Math.random) agar render SSR & hydrasi identik. */
const SEED_AWAL = 1;

/** PRNG mulberry32 — deterministik sehingga aman dari hydration mismatch. */
function buatRandom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Acak Fisher–Yates — urutan slide acak namun deterministik per seed. */
function acak(modules: ErpModule[], seed: number): ErpModule[] {
  const out = [...modules];
  const rand = buatRandom(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Showcase modul ERP pada panel kiri halaman login — slideshow maksimal
 * `PER_SLIDE` (6) box per slide, 3 box per baris. Hanya modul BISNIS yang
 * ditampilkan: modul core (`isCore`, system) bukan modul bisnis sehingga
 * dikecualikan. Setiap siklus slide penuh kisi diacak ulang (seed baru)
 * agar tampilan bervariasi.
 */
export function LoginModuleShowcase() {
  const bisnis = useMemo(
    () => ERP_MODULES.filter((m) => m.status === "available" && !m.isCore),
    [],
  );
  const [tick, setTick] = useState(0);

  // Panjang siklus stabil (tidak tergantung seed) — jumlah slide per kisi acak.
  const cycleLen = Math.max(Math.ceil(bisnis.length / PER_SLIDE), 1);
  const slide = tick % cycleLen;
  // Seed naik tiap satu siklus penuh → kisi diacak ulang saat kembali ke slide 1.
  const seed = SEED_AWAL + Math.floor(tick / cycleLen);

  const slides = useMemo(() => {
    const shuffled = acak(bisnis, seed);
    const out: ErpModule[][] = [];
    for (let i = 0; i < shuffled.length; i += PER_SLIDE)
      out.push(shuffled.slice(i, i + PER_SLIDE));
    return out;
  }, [bisnis, seed]);

  useEffect(() => {
    if (cycleLen <= 1) return;
    const t = setInterval(() => setTick((v) => v + 1), ROTATE_MS);
    return () => clearInterval(t);
  }, [cycleLen]);

  const current = slides[slide] ?? [];

  return (
    <div className="grid grid-cols-3 gap-4">
      {current.map((mod, i) => (
        <motion.div
          key={`${seed}-${mod.key}`}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: i * 0.05 }}
          className="rounded-2xl border border-white/20 bg-white/10 p-4 backdrop-blur"
        >
          <span
            className={cn(
              "flex size-11 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md",
              mod.tone,
            )}
          >
            <mod.icon className="size-5" />
          </span>
          <p className="mt-3 text-sm font-semibold text-white">{mod.name}</p>
          <p className="mt-1 line-clamp-2 text-xs leading-snug text-blue-100">
            {topFeatures(mod.features, 3)}
          </p>
        </motion.div>
      ))}
    </div>
  );
}
