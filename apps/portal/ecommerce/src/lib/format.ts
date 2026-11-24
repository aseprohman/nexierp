/**
 * Format tampilan portal — rupiah, tanggal Indonesia, hitung mundur, inisial.
 * Fungsi murni tanpa I/O (aman SSR & client).
 */

/** Rupiah — Rp120.000 (tanpa desain; money = number di kontrak ECOM). */
export function rupiah(nilai: number | null | undefined): string {
  if (nilai == null || Number.isNaN(nilai)) return "—";
  return `Rp${new Intl.NumberFormat("id-ID").format(Math.round(nilai))}`;
}

/** Angka terjual ringkas — 1200 → "1,2 rb". */
export function formatTerjual(n: number | null | undefined): string {
  if (n == null) return "0";
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(".", ",").replace(",0", "")} rb`;
  return String(n);
}

/** Tanggal-jam Indonesia — 19 Nov 2026, 14.05. */
export function tanggal(iso: string | null | undefined, jam = false): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(jam ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(d);
}

/** Selisih waktu → "HH:MM:SS" untuk hitung mundur (batas bayar). */
export function formatMundur(msTersisa: number): string {
  if (msTersisa <= 0) return "00:00:00";
  const totalDetik = Math.floor(msTersisa / 1000);
  const h = Math.floor(totalDetik / 3600);
  const m = Math.floor((totalDetik % 3600) / 60);
  const s = totalDetik % 60;
  const dua = (n: number) => String(n).padStart(2, "0");
  return `${dua(h)}:${dua(m)}:${dua(s)}`;
}

/** Inisial nama — "Budi Santoso" → "BS". */
export function inisialOf(nama: string | null | undefined): string {
  if (!nama) return "?";
  return nama
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");
}

/** Persen diskon murni dari harga flash/normal — dibulatkan, 0 bila tak diskon. */
export function persenDiskon(hargaSekarang: number, hargaNormal: number | null | undefined): number {
  if (!hargaNormal || hargaNormal <= hargaSekarang) return 0;
  return Math.round(((hargaNormal - hargaSekarang) / hargaNormal) * 100);
}
