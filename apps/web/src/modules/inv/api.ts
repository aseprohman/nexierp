/**
 * API modul INVENTORY — barrel akar modul.
 *
 * - Implementasi per fitur hidup di `{fitur}/api.ts` (SATU-SATUNYA jalur
 *   HTTP fitur: stok, gerakan). File ini menyimpan util wire bersama
 *   (`InvPage`, `toPage`, `qs`, `MasterListParams`) + query key granular
 *   `invKeys` (akar key tetap satu di akar modul), lalu me-re-ekspor seluruh
 *   simbol fitur supaya konsumen lintas modul tidak pecah. Konsumen baru
 *   boleh impor langsung dari folder fitur.
 * - API referensi ringkas yang masih dipakai fitur stok/gerakan (lookup
 *   produk, lot, kemasan; opsi gudang/lokasi/unit) tinggal sebagai berkas
 *   slim di `api/<fitur>-api.ts`.
 * - Semua tipe view/DTO dari `@nexierp/schemas` (z.infer) — DILARANG mirror
 *   hand-made (guard satu sumber G8/G10).
 * - Optimistic locking: PATCH/DELETE menyertakan `version` di body (If-Match
 *   versi repo — 409 VERSI_BENTROK berarti data berubah, refresh dulu).
 */
import { type ApiEnvelope } from "@/lib/api-client";
import type { InvListQuery } from "@nexierp/schemas";

/* ------------------------------------------------------------------ */
/* Tipe & util umum (dipakai folder fitur via `../api`)                */
/* ------------------------------------------------------------------ */

/** Hasil list ber-paginasi server — sumber angka = `meta` amplop backend. */
export interface InvPage<T> {
  rows: T[];
  total: number;
  totalPages: number;
  page: number;
}

export function toPage<T>(env: ApiEnvelope<T[]>): InvPage<T> {
  const rows = Array.isArray(env.data) ? env.data : [];
  return {
    rows,
    total: env.meta?.total ?? rows.length,
    totalPages: env.meta?.totalPages ?? 1,
    page: env.meta?.page ?? 1,
  };
}

type QsValue = string | number | boolean | null | undefined;

/** Rakit query string — nilai kosong/null dilewati (kontrak `filter[k]=v`). */
export function qs(params: Record<string, QsValue>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/** Param list master (unit/gudang/lokasi) — schema paket. */
export type MasterListParams = Partial<InvListQuery>;

/* ------------------------------------------------------------------ */
/* Query keys granular (akar tetap di sini — segmen per fitur)         */
/* ------------------------------------------------------------------ */

export const invKeys = {
  root: ["inv"] as const,
  mutasi: (p: unknown) => ["inv", "mutasi", p] as const,
  mutasiDetail: (id: number | string | null) => ["inv", "mutasi", "detail", id] as const,
  mutasiGrEligible: ["inv", "mutasi", "gr-eligible"] as const,
  gerakan: (p: unknown) => ["inv", "gerakan", p] as const,
  saldo: (p: unknown) => ["inv", "saldo", p] as const,
  atp: (ids: number[]) => ["inv", "atp", ids] as const,
};

/* ------------------------------------------------------------------ */
/* Barrel fitur                                                        */
/* ------------------------------------------------------------------ */

export * from "@/modules/inv/api/gudang-api";
export * from "@/modules/inv/api/kemasan-api";
export * from "@/modules/inv/api/lot-api";
export * from "@/modules/inv/api/produk-api";
export * from "@/modules/inv/api/stok-api";
export * from "@/modules/inv/api/gerakan-api";
export * from "@/modules/inv/api/unit-api";
