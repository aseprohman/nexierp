"use client";

import { useCallback, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  paginate,
  pageRangeLabel,
  type PagedResult,
} from "@/lib/pagination";

/**
 * Pager modul System — SATU sumber untuk state paging + UI footer tabel.
 *
 * Terdiri dari:
 *  - `usePager()`  : state `page` + `pageSize` (ganti ukuran → reset ke
 *    halaman 1), dipasangkan dengan `paginate()` dari `lib/pagination`.
 *  - `PageSizeSelect` : select ukuran halaman (opsi PAGE_SIZE_OPTIONS).
 *  - `ListPager`   : footer tabel — label rentang baris, tombol prev/next,
 *    posisi halaman & select ukuran. Tampil bila ada data.
 *
 * Paging bersifat UI-level (memori) — endpoint server-paged tidak diubah.
 */

/** State paging satu grid: halaman aktif + ukuran halaman. */
export function usePager(initialPageSize: number = DEFAULT_PAGE_SIZE) {
  const [page, setPageState] = useState(1);
  const [pageSize, setPageSizeState] = useState(initialPageSize);

  const setPage = useCallback((p: number) => setPageState(p), []);
  /** Ganti ukuran halaman selalu kembali ke halaman 1 (posisi baris hilang). */
  const setPageSize = useCallback((n: number) => {
    setPageSizeState(n);
    setPageState(1);
  }, []);

  return { page, setPage, pageSize, setPageSize };
}

/** Potong `rows` sesuai state `usePager` — pembungkus tipis `paginate`. */
export function usePagedRows<T>(
  rows: T[] | undefined,
  pager: ReturnType<typeof usePager>,
): PagedResult<T> {
  return useMemo(
    () => paginate(rows ?? [], pager.page, pager.pageSize),
    [rows, pager.page, pager.pageSize],
  );
}

/** Select ukuran halaman — opsi dari PAGE_SIZE_OPTIONS (lib/pagination). */
export function PageSizeSelect(props: {
  value: number;
  onChange: (n: number) => void;
  className?: string;
}) {
  return (
    <div className={props.className}>
      <Select
        value={String(props.value)}
        onValueChange={(v) => props.onChange(Number(v))}
      >
        <SelectTrigger
          className="h-8 w-[104px] text-xs"
          aria-label="Ukuran halaman"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PAGE_SIZE_OPTIONS.map((n) => (
            <SelectItem key={n} value={String(n)}>
              {n} / halaman
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Footer pager tabel — rentang baris + navigasi + select ukuran halaman. */
export function ListPager(props: {
  result: PagedResult<unknown>;
  setPage: (p: number) => void;
  setPageSize: (n: number) => void;
  className?: string;
}) {
  const { result } = props;
  if (result.total === 0) return null;
  return (
    <div
      className={
        props.className ??
        "flex flex-wrap items-center justify-between gap-3 border-t px-1 pt-3 mt-1"
      }
    >
      <p className="text-xs text-muted-foreground">{pageRangeLabel(result)}</p>
      <div className="flex flex-wrap items-center gap-2">
        {result.pageCount > 1 && (
          <>
            <Button
              variant="outline"
              size="sm"
              className="h-8"
              disabled={result.page <= 1}
              onClick={() => props.setPage(result.page - 1)}
            >
              <ChevronLeft className="size-4" /> Sebelumnya
            </Button>
            <span className="px-1 text-xs text-muted-foreground">
              Hal. {result.page}/{result.pageCount}
            </span>
            <Button
              variant="outline"
              size="sm"
              className="h-8"
              disabled={result.page >= result.pageCount}
              onClick={() => props.setPage(result.page + 1)}
            >
              Berikutnya <ChevronRight className="size-4" />
            </Button>
          </>
        )}
        <PageSizeSelect value={result.pageSize} onChange={props.setPageSize} />
      </div>
    </div>
  );
}

/* ================================================================== */
/* Paging SERVER (live-tabel-server)                                   */
/* ================================================================== */

/**
 * Footer pager tabel PAGING SERVER — sumber angka = `meta` respons backend
 * (`page, totalPages, total`), halaman sudah di-clamp pemanggil ke halaman
 * valid terakhir (`Math.min(requestedPage, totalPages)`). Sembunyi bila
 * tidak ada baris.
 */
export function ServerPager(props: {
  page: number;
  pageCount: number;
  total: number;
  pageSize: number;
  setPage: (p: number) => void;
  setPageSize: (n: number) => void;
  className?: string;
}) {
  const { page, pageCount, total, pageSize } = props;
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <div
      className={
        props.className ??
        "flex flex-wrap items-center justify-between gap-3 border-t px-1 pt-3 mt-1"
      }
    >
      <p className="text-xs text-muted-foreground">
        {from}–{to} dari {total}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {pageCount > 1 && (
          <>
            <Button
              variant="outline"
              size="sm"
              className="h-8"
              disabled={page <= 1}
              onClick={() => props.setPage(page - 1)}
            >
              <ChevronLeft className="size-4" /> Sebelumnya
            </Button>
            <span className="px-1 text-xs text-muted-foreground">
              Hal. {page}/{pageCount}
            </span>
            <Button
              variant="outline"
              size="sm"
              className="h-8"
              disabled={page >= pageCount}
              onClick={() => props.setPage(page + 1)}
            >
              Berikutnya <ChevronRight className="size-4" />
            </Button>
          </>
        )}
        <PageSizeSelect value={pageSize} onChange={props.setPageSize} />
      </div>
    </div>
  );
}

/**
 * Input pencarian tabel — nilai diketik masuk state langsung; DEBOUNCE 300 ms
 * dilakukan pemanggil (`useDebouncedValue`) sebelum masuk query key (pola
 * live-tabel-server: search = parameter `search=` ke server).
 */
export function TableSearch(props: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <div className={props.className ?? "relative w-full max-w-xs"}>
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        placeholder={props.placeholder}
        className="h-8 pl-8"
        aria-label={props.placeholder}
      />
    </div>
  );
}
