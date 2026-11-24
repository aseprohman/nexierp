/**
 * API fitur STOK — saldo on-hand/dipesan/tersedia, recompute, ATP.
 * Jalur HTTP fitur; util wire & query key satu sumber dari akar modul inv.
 */
import { apiData, apiRequest } from "@/lib/api-client";
import { toPage, qs } from "@/modules/inv/api";
import type {
  AtpItemView,
  SaldoRecomputeView,
  SaldoStokView,
} from "@nexierp/schemas";

/* ------------------------------------------------------------------ */
/* Stok — saldo, recompute, ATP                                        */
/* ------------------------------------------------------------------ */

export interface SaldoListParams {
  idLokasi?: number | null;
  idProduk?: number | null;
  idGudang?: number | null;
  onlyBelowMin?: boolean;
  search?: string;
  page?: number;
  limit?: number;
  sort?: string;
}

export function fetchSaldo(params: SaldoListParams = {}) {
  return apiRequest<SaldoStokView[]>(
    `/inventory/stok/saldo${qs({ ...params })}`,
  ).then(toPage);
}
export const recomputeSaldo = () =>
  apiData<SaldoRecomputeView>("/inventory/stok/saldo/recompute", {
    method: "POST",
    body: "{}",
  });
/** ATP — `?produkIds=1,2,3` (maks 200 produk per query). */
export function fetchAtp(produkIds: number[]) {
  return apiData<AtpItemView[]>(
    `/inventory/stok/saldo/atp${qs({ produkIds: produkIds.join(",") })}`,
  );
}
