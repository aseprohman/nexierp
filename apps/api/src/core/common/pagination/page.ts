import type { ParsedPageRequest } from "./page-request.dto";

/** Metadata pagination `Page<T>` (konvensi §6). */
export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** Amplop respons list seragam: `Page<T>{ data, meta }`. */
export interface Page<T> {
  data: T[];
  meta: PageMeta;
}

/**
 * Susun `Page<T>` dari data halaman + total baris + request ter-parse.
 * `total` = jumlah seluruh baris (hasil COUNT), bukan panjang halaman.
 */
export function buildPage<T>(data: readonly T[] | undefined, total: number, req: ParsedPageRequest): Page<T> {
  const totalPages = Math.ceil(Math.max(0, total) / Math.max(1, req.limit));
  return {
    data: (data ?? []) as T[],
    meta: {
      page: req.page,
      limit: req.limit,
      total,
      totalPages,
    },
  };
}
