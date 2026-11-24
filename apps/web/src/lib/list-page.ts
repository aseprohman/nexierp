/**
 * Bentuk halaman list & helper fetch-nya (L1) — dipakai banyak modul web —
 * hasil audit reusable-coder (E5a). Amplop backend `{data, meta?}` dipetakan
 * SATU kali di sini.
 */
import { apiRequest, type ApiEnvelope } from "@/lib/api-client";

/** Halaman list seragam (pola live-tabel-server). */
export interface Page<T> {
  rows: T[];
  total: number;
  totalPages: number;
  page: number;
}

/** Params list seragam — `filters` jadi `filter[k]=v` di query string. */
export interface ListParams {
  page?: number;
  limit?: number;
  sort?: string;
  search?: string;
  filters?: Record<string, string | number | undefined>;
}

/** Susun query string `?page&limit&sort&search&filter[k]=v` — kosong dibuang. */
export function buildQuery(params: ListParams): string {
  const parts: string[] = [];
  if (params.page !== undefined) parts.push(`page=${encodeURIComponent(String(params.page))}`);
  if (params.limit !== undefined) parts.push(`limit=${encodeURIComponent(String(params.limit))}`);
  if (params.sort) parts.push(`sort=${encodeURIComponent(params.sort)}`);
  if (params.search) parts.push(`search=${encodeURIComponent(params.search)}`);
  for (const [k, v] of Object.entries(params.filters ?? {})) {
    if (v === undefined || v === null || v === "") continue;
    parts.push(`filter[${encodeURIComponent(k)}]=${encodeURIComponent(String(v))}`);
  }
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}

/** Amplop `{data, meta?}` → halaman seragam (baris non-array → kosong). */
export function toPage<T>(env: ApiEnvelope<T[]>): Page<T> {
  const rows = Array.isArray(env.data) ? env.data : [];
  return {
    rows,
    total: env.meta?.total ?? rows.length,
    totalPages: env.meta?.totalPages ?? 1,
    page: env.meta?.page ?? 1,
  };
}

/** GET list paginasi server — SATU pintu fetch halaman modul. */
export async function fetchPage<T>(
  path: string,
  params: ListParams = {},
): Promise<Page<T>> {
  return toPage(await apiRequest<T[]>(`${path}${buildQuery(params)}`));
}
