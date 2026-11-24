"use client";

import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: string;
  value: string;
  icon: LucideIcon;
  hint?: string;
  badge?: React.ReactNode;
  iconClassName?: string;
  index?: number;
  loading?: boolean;
}

export function StatCard({
  label,
  value,
  icon: Icon,
  hint,
  badge,
  iconClassName,
  index = 0,
  loading,
}: StatCardProps) {
  // Angka panjang (mis. "Rp 26.295.000") mengecilkan font agar tidak terpotong
  // oleh truncate — nilai aktual tetap terbaca utuh di layout sempit.
  const valueSize =
    value.length >= 14
      ? "text-base"
      : value.length >= 12
        ? "text-lg"
        : value.length >= 10
          ? "text-xl"
          : "text-2xl";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.06 }}
    >
      <Card className="gap-0 py-0">
        <CardContent className="flex items-start justify-between gap-3 p-5">
          <div className="min-w-0">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {label}
            </p>
            {loading ? (
              <div className="mt-2">
                <Skeleton className="h-7 w-28" />
              </div>
            ) : (
              <p
                className={cn(
                  "mt-1.5 truncate font-bold tracking-tight",
                  valueSize,
                )}
              >
                {value}
              </p>
            )}
            <div className="mt-2 flex items-center gap-2">
              {hint && (
                <p className="truncate text-xs text-muted-foreground">{hint}</p>
              )}
              {badge}
            </div>
          </div>
          <span
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary",
              iconClassName,
            )}
          >
            <Icon className="size-5" />
          </span>
        </CardContent>
      </Card>
    </motion.div>
  );
}
