/**
 * Helper error domain fitur shop — SATU titik pemetaan ApiError → pesan
 * Indonesia untuk toast/form. Kode ECOM-xxx dari @nexierp/schemas/ecom
 * (DESKRIPSI_KODE_ERROR_ECOM — satu sumber, tanpa mirror).
 */

import { ApiError } from "@/lib/api-client";
import { DESKRIPSI_KODE_ERROR_ECOM } from "@nexierp/schemas";

/** Pesan ramah untuk toast — detail server dipertahankan bila ada. */
export function pesanErrorShop(err: unknown, bawaan: string): string {
  if (err instanceof ApiError) {
    if (err.issues?.length) {
      return err.issues.map((i) => `${i.field}: ${i.message}`).join(" · ");
    }
    const deskripsi = DESKRIPSI_KODE_ERROR_ECOM[err.code];
    if (deskripsi && err.code.startsWith("ECOM")) return deskripsi;
    return err.message || bawaan;
  }
  if (err instanceof Error && err.message) return err.message;
  return bawaan;
}

/** 401 → perlu login (hooks pakai ini untuk redirect /masuk). */
export function perluLogin(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401;
}
