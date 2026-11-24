"use client";

/**
 * Satu KPI ber-taut — klik mengarah ke halaman sumber (drill-down).
 * Tanpa `href`: kartu statis (sumber angka = halaman pemiliknya sendiri).
 * Komposisi `StatCard` (shared) — bukan kartu stat baru.
 */
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";

export function KpiCard(props: {
  label: string;
  value: string;
  hint?: string;
  icon: LucideIcon;
  /** Tautan drill-down ke halaman sumber; tanpa href = kartu statis. */
  href?: string;
  /** Slot tambahan samping hint (mis. badge delta ▲▼) — opsional. */
  badge?: React.ReactNode;
  loading: boolean;
  index: number;
  iconClassName?: string;
}) {
  const card = (
    <StatCard
      label={props.label}
      value={props.value}
      hint={props.hint}
      icon={props.icon}
      badge={props.badge}
      iconClassName={props.iconClassName}
      loading={props.loading}
      index={props.index}
    />
  );
  if (!props.href) return card;
  return (
    <Link href={props.href} aria-label={`Buka ${props.label}`} className="block">
      {card}
    </Link>
  );
}
