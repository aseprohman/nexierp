/**
 * Helper error API bersama FE (L1) — dipakai banyak modul (shipment/hr/acc/
 * pgw/purchasing, …) — hasil audit reusable-coder
 * (E1/E2/E3): `apiErrorMessage` parametrik, `applyApiIssues` duplikat polos,
 * `isVersiBentrok` parametrik kode domain. Nama generik TANPA kata modul
 * (R6); pesan & kode domain tetap milik errors.ts modul (wrapper tipis).
 */
import { ApiError } from "@/lib/api-client";

/**
 * Pesan ramah-user dari error apa pun — `detail` server tampil apa adanya
 * (STD-10). Opsi modul:
 *  - `petaPesan`        : pesan ramah per kode domain (fallback `e.message`);
 *  - `hanyaBilaGenerik` : peta dipakai HANYA bila detail kosong / berpola
 *    `HTTP <kode>` (detail bermakna menang — pola problem+json);
 *  - `sempurnakan`      : transformasi akhir pesan (mis. suffix kode domain).
 */
export function apiErrorMessage(
  e: unknown,
  opts?: {
    petaPesan?: Record<string, string | undefined>;
    hanyaBilaGenerik?: boolean;
    sempurnakan?: (e: ApiError, pesan: string) => string;
  },
): string {
  if (e instanceof ApiError) {
    const detail = e.message;
    const generik = detail.trim() === "" || /^HTTP \d+/.test(detail.trim());
    const pakaiPeta = opts?.petaPesan != null && (!opts.hanyaBilaGenerik || generik);
    const pesan = pakaiPeta ? (opts?.petaPesan?.[e.code] ?? e.message) : e.message;
    return opts?.sempurnakan ? opts.sempurnakan(e, pesan) : pesan;
  }
  if (e instanceof Error) return e.message;
  return "Terjadi kesalahan tak terduga.";
}

/** Terapkan field issues (400) ke form react-hook-form — true bila ada yang dipetakan. */
export function applyApiIssues(
  e: unknown,
  setError: (field: string, err: { message: string }) => void,
): boolean {
  if (!(e instanceof ApiError) || !e.issues?.length) return false;
  for (const issue of e.issues) setError(issue.field, { message: issue.message });
  return true;
}

/**
 * 409 optimistic locking (STD-07) — data berubah di server, refresh dulu.
 * `kodeDomain` = kode katalog modul (mis. `KODE_ERROR_AKD.VERSI_BENTROK`);
 * `kodeLiteral` = fallback literal historis (mis. `"PPDB-026"`); pesan yang
 * memuat `versi|bentrok` tetap diterima sebagai sinyal terakhir.
 */
export function isVersiBentrok(
  e: unknown,
  kodeDomain?: string,
  kodeLiteral?: string,
): boolean {
  return (
    e instanceof ApiError &&
    e.status === 409 &&
    (e.code === kodeDomain || e.code === kodeLiteral || /versi|bentrok/i.test(e.message))
  );
}
