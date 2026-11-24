const idr = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

const compactIdr = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  notation: "compact",
  maximumFractionDigits: 1,
});

const number = new Intl.NumberFormat("id-ID");

export function formatIDR(value: number) {
  return idr.format(value);
}

export function formatCompactIDR(value: number) {
  return compactIdr.format(value);
}

export function formatNumber(value: number) {
  return number.format(value);
}

export function formatDate(value: string | Date) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function formatDateTime(value: string | Date) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function formatCompactNumber(value: number) {
  return new Intl.NumberFormat("id-ID", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

/**
 * Label sumbu chart bernilai Rupiah dalam skala singkat tanpa awalan "Rp":
 * M (miliar) · jt (jutaan) · rb (ribuan) — agar tidak terpotong di sumbu kiri.
 */
export function formatAxisIDR(value: number): string {
  const abs = Math.abs(value);
  const trim = (n: number) =>
    new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(n);
  if (abs >= 1_000_000_000) return `${trim(value / 1_000_000_000)} M`;
  if (abs >= 1_000_000) return `${trim(value / 1_000_000)} jt`;
  if (abs >= 1_000) return `${trim(value / 1_000)} rb`;
  return trim(value);
}

/** Keterangan skala yang ditempel pada kartu chart bernilai Rupiah. */
export const AXIS_SCALE_NOTE = "Sumbu nilai: jt (jutaan) · rb (ribuan) Rupiah";
