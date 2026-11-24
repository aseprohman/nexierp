/**
 * API modul AI (AI-LLM — provider/model LLM multi-vendor, harga historis,
 * pemakaian & budget) — barrel akar modul.
 *
 * - Implementasi per fitur hidup di `api/<fitur>-api.ts` (SATU-SATUNYA jalur
 *   HTTP fitur: pemakaian, provider, model+harga). File ini menyimpan util
 *   wire bersama (`AiPage`, `toPage`, `qs`, `apiDeleteBody`) + query key
 *   granular `aiKeys` (akar key tetap satu di akar modul), lalu me-re-ekspor
 *   seluruh simbol fitur supaya konsumen lintas modul tidak pecah. Konsumen
 *   baru boleh impor langsung dari `api/<fitur>-api`.
 * - Semua tipe view/DTO dari `@nexierp/schemas` (z.infer) — DILARANG mirror
 *   hand-made (guard satu sumber G8/G10); konstanta kosakata & kode error
 *   (LABEL_*, KODE_ERROR_AI) juga dari paket.
 * - Optimistic locking: PATCH/DELETE menyertakan `version` di body (If-Match
 *   versi repo — 409 AI-003 VERSI_BENTROK berarti data berubah, refresh dulu).
 * - Keputusan pemilik 2026-11-23: token TIDAK pernah diekspos ke UI — seluruh
 *   angka yang tampil adalah nilai uang (biaya/budget/harga).
 */
import { apiData, type ApiEnvelope } from "@/lib/api-client";

/* ------------------------------------------------------------------ */
/* Tipe & util umum (dipakai api/<fitur>-api via `@/modules/ai/api`)   */
/* ------------------------------------------------------------------ */

/** Hasil list ber-paginasi server — sumber angka = `meta` amplop backend. */
export interface AiPage<T> {
  rows: T[];
  total: number;
  totalPages: number;
  page: number;
}

export function toPage<T>(env: ApiEnvelope<T[]>): AiPage<T> {
  const rows = Array.isArray(env.data) ? env.data : [];
  return {
    rows,
    total: env.meta?.total ?? rows.length,
    totalPages: env.meta?.totalPages ?? 1,
    page: env.meta?.page ?? 1,
  };
}

type QsValue = string | number | boolean | null | undefined;

/** Rakit query string — nilai kosong/null dilewati (kontrak filter endpoint). */
export function qs(params: Record<string, QsValue>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/** DELETE dengan body `{version}` (If-Match gaya repo — hapus ber-version). */
export async function apiDeleteBody<T>(path: string, body: unknown): Promise<T> {
  return apiData<T>(path, {
    method: "DELETE",
    body: body === undefined ? "{}" : JSON.stringify(body),
  });
}

/* ------------------------------------------------------------------ */
/* Query keys granular (akar tetap di sini — segmen per fitur)         */
/* ------------------------------------------------------------------ */

export const aiKeys = {
  root: ["ai"] as const,
  /* Utama — dashboard biaya (pemakaian append-only + rekap bulanan) */
  pemakaian: (p: unknown) => ["ai", "pemakaian", p] as const,
  pemakaianRekap: ["ai", "pemakaianRekap"] as const,
  /* Opsi model AKTIF (form panggilan & pemilih model) */
  opsiModel: ["ai", "opsiModel"] as const,
  /* Master — provider LLM + opsi provider (form model) */
  provider: (p: unknown) => ["ai", "provider", p] as const,
  opsiProvider: ["ai", "opsiProvider"] as const,
  /* Master — model LLM + harga historis per model */
  model: (p: unknown) => ["ai", "model", p] as const,
  harga: (idModel: number | null) => ["ai", "model", "harga", idModel] as const,
};

/* ------------------------------------------------------------------ */
/* Barrel fitur (konsumen baru boleh impor langsung dari folder kind)  */
/* ------------------------------------------------------------------ */

export * from "@/modules/ai/api/pemakaian-api";
export * from "@/modules/ai/api/provider-api";
export * from "@/modules/ai/api/model-api";
