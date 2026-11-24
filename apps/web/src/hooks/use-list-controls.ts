"use client";

/**
 * Kontrol list live-tabel-server generik (L1) — search debounce 300 ms +
 * sort toggle + paging server — hasil audit reusable-coder (E6). SEMUA filter lokal halaman dikirim lewat
 * `extraFilters` dan masuk fingerprint `pageKey` — ganti filter apa pun →
 * halaman otomatis reset ke 1 (useServerPage).
 */
import { useState } from "react";

import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useServerPage } from "@/hooks/use-server-page";

/** Fingerprint stabil objek filter — urut kunci agar deterministik antar render. */
export function fingerprintFilter(filters: Record<string, string>): string {
  return Object.keys(filters)
    .sort()
    .map((k) => `${k}=${filters[k]}`)
    .join("&");
}

export function useListControls(
  defaultSort = "-created_at",
  extraFilters: Record<string, string> = {},
) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState(defaultSort);

  const debouncedSearch = useDebouncedValue(search, 300);
  const pageKey = `${debouncedSearch}|${sort}|${fingerprintFilter(extraFilters)}`;
  const { requestedPage, setPage } = useServerPage(pageKey);

  const toggleSort = (field: string) =>
    setSort((cur) => (cur === field ? `-${field}` : field));

  return {
    search,
    setSearch,
    debouncedSearch,
    sort,
    toggleSort,
    pageKey,
    requestedPage,
    setPage,
  };
}
