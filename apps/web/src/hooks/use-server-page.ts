"use client";

import { useCallback, useState } from "react";

/**
 * State paging SISI SERVER (hook generik lintas modul — dipakai tabel
 * live-tabel-server): mengganti filter/search mengubah `pageKey` sehingga
 * halaman otomatis reset ke 1 TANPA setState di effect (state turunan dari
 * key, pola turunan `useItemPage` halaman items).
 *
 * Clamp tampilan ke halaman valid terakhir (data menyusut setelah hapus/
 * filter) dilakukan pemanggil: `page = Math.min(requestedPage, totalPages)`.
 *
 * @param pageKey fingerprint filter aktif — berubah = kembali ke halaman 1
 */
export function useServerPage(pageKey: string) {
  const [pageState, setPageState] = useState({ key: pageKey, page: 1 });
  const requestedPage = pageState.key === pageKey ? pageState.page : 1;
  const setPage = useCallback(
    (p: number) => setPageState({ key: pageKey, page: p }),
    [pageKey],
  );
  return { requestedPage, setPage };
}
