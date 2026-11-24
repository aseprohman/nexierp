"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { CircleOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { BrandLogo } from "@/components/brand-logo";
import { ERP_MODULES, getModuleHomeHref, topFeatures } from "@/config/modules";
import { isModuleEnabled, useModuleRegistry } from "@/hooks/use-modules";
import { useAuthStore } from "@/stores/auth-store";
import { cn } from "@/lib/utils";

/**
 * Gate — overview modul ERP setelah login.
 * Hanya modul yang diaktifkan (registry System) yang dirender —
 * modul nonaktif tidak muncul sama sekali; kelola via System & Authorization → Modul.
 */
export function ModuleGate() {
  const user = useAuthStore((s) => s.user);
  const registry = useModuleRegistry().data;

  // Registry belum termuat (undefined) dianggap semua aktif — anti-flicker (use-modules.ts).
  const enabledModules = ERP_MODULES.filter(
    (mod) => mod.status === "available" && isModuleEnabled(registry, mod.key),
  );

  return (
    <div className="mx-auto w-full">
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="mb-8 flex flex-wrap items-end justify-between gap-4"
      >
        <div className="flex items-center gap-4">
          <BrandLogo size="lg" />
          <div className="hidden h-12 w-px bg-border sm:block" />
          <div>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              Selamat datang, {user?.name.split(" ")[0] ?? "Pengguna"}
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Pilih modul untuk mulai bekerja — semua fitur aktif di NexiERP.
            </p>
          </div>
        </div>
      </motion.div>

      {enabledModules.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed p-12 text-center">
          <CircleOff className="size-10 text-muted-foreground/50" aria-hidden />
          <p className="text-base font-semibold tracking-tight">
            Belum ada modul yang diaktifkan
          </p>
          <p className="max-w-md text-sm text-muted-foreground">
            Aktifkan modul lewat System & Authorization → Modul, atau hubungi administrator Anda.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {enabledModules.map((mod, idx) => {
            const Card = (
              <motion.div
                key={mod.key}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: idx * 0.06 }}
                whileHover={{ y: -4 }}
                className="group relative flex h-full cursor-pointer flex-col rounded-2xl border bg-gradient-to-b from-white to-slate-200 p-5 shadow-xs transition-shadow hover:shadow-lg hover:shadow-primary/10"
              >
                <div className="flex items-start justify-between">
                  <span
                    className={cn(
                      "flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-md",
                      mod.tone,
                    )}
                  >
                    <mod.icon className="size-7" />
                  </span>
                  <Badge variant="success">Aktif</Badge>
                </div>
                <p className="mt-4 text-base font-bold tracking-tight">
                  {mod.name}
                </p>
                <p className="mt-1 flex-1 text-[13px] leading-relaxed text-muted-foreground">
                  {topFeatures(mod.features)}
                </p>

                <p className="mt-4 text-xs font-semibold text-primary group-hover:underline">
                  Buka modul →
                </p>
              </motion.div>
            );
            return mod.href ? (
              <Link
                key={mod.key}
                href={getModuleHomeHref(mod.key)}
                className="h-full"
              >
                {Card}
              </Link>
            ) : (
              Card
            );
          })}
        </div>
      )}
    </div>
  );
}
