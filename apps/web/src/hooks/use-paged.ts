"use client";

import { useCallback, useMemo, useState } from "react";
import {
  DEFAULT_PAGE_SIZE,
  pageRangeLabel,
  paginate,
  searchRows,
  type PagedResult,
  type SearchFieldGetter,
} from "@/lib/pagination";

/**
 * Hook standar paging + pencarian untuk tabel transaksi (helper paging klien).
 *
 * Data penuh (dari API) masuk lewat `rows`; filter
 * pencarian & halaman dikelola di sini. Ganti search/filter reset halaman
 * ke 1 secara turunan (derived state — tanpa effect), dan paginate() selalu
 * men-clamp halaman ke rentang valid agar tidak pernah berhenti di halaman
 * kosong saat data menyusut.
 */
export function usePaged<T>(
  rows: T[] | undefined,
  opts: {
    /** Ukuran halaman (default DEFAULT_PAGE_SIZE = 20 — lihat lib/pagination). */
    pageSize?: number;
    /** Kata kunci pencarian dari input di halaman. */
    search?: string;
    /** Field yang disearch — getter per baris. */
    searchFields: SearchFieldGetter<T>;
    /** Nilai filter tambahan: berubah → halaman kembali ke 1. */
    resetKey?: string;
  },
): PagedResult<T> & {
  /** Halaman aktif (1-based, sudah dinormalisasi). */
  page: number;
  setPage: (page: number) => void;
  /** Label "1–10 dari 47" untuk footer tabel. */
  rangeLabel: string;
} {
  const pageSize = opts.pageSize ?? DEFAULT_PAGE_SIZE;
  const key = `${opts.search ?? ""}|${opts.resetKey ?? ""}`;
  const [state, setState] = useState({ key, page: 1 });
  // Derived reset: key berubah → halaman efektif kembali ke 1.
  const page = state.key === key ? state.page : 1;

  const filtered = useMemo(
    () => searchRows(rows ?? [], opts.search, opts.searchFields),
    [rows, opts.search, opts.searchFields],
  );
  const result = useMemo(
    () => paginate(filtered, page, pageSize),
    [filtered, page, pageSize],
  );

  const setPage = useCallback((p: number) => setState({ key, page: p }), [key]);

  return {
    ...result,
    page: result.page,
    setPage,
    rangeLabel: pageRangeLabel(result),
  };
}
