"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

/**
 * Data grid generik di atas primitives Table — pencarian + pagination
 * terpasang sekali di sini, halaman tinggal mendeklarasikan kolom.
 *
 * ```
 * <DataTable
 *   columns={[{ key: "name", header: "Nama" }, { key: "act", header: "", render: (row) => ... }]}
 *   rows={rows}
 *   rowKey={(row) => row.id}
 *   searchable pageSize={10}
 * />
 * ```
 */

export interface DataTableColumn<T> {
  /** Nama field baris — juga dipakai untuk pencarian (String(row[key])). */
  key: string;
  header: React.ReactNode;
  className?: string;
  headClassName?: string;
  /** Kustomisasi sel — default menampilkan String(row[key]). */
  render?: (row: T, index: number) => React.ReactNode;
  /** Teks baris yang disertakan dalam pencarian untuk kolom ini. */
  searchValue?: (row: T) => string;
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** Aktifkan kotak pencarian (substring, case-insensitive). */
  searchable?: boolean;
  searchPlaceholder?: string;
  /** Kustomisasi predikat pencarian — default gabungan teks kolom. */
  searchFilter?: (row: T, query: string) => boolean;
  /** Baris per halaman — 0 = tanpa pagination. Default 10. */
  pageSize?: number;
  pageSizeOptions?: number[];
  emptyTitle?: string;
  emptyDescription?: string;
  isLoading?: boolean;
  loadingRows?: number;
  /** Konten tambahan di kanan kotak pencarian (filter, tombol, dst.). */
  toolbarExtra?: React.ReactNode;
  wrapperClassName?: string;
  contentClassName?: string;
  onRowClick?: (row: T) => void;
}

const DEFAULT_SIZE = 10;

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  searchable = false,
  searchPlaceholder = "Cari…",
  searchFilter,
  pageSize = DEFAULT_SIZE,
  pageSizeOptions = [10, 25, 50],
  emptyTitle = "Tidak ada data",
  emptyDescription,
  isLoading = false,
  loadingRows = 6,
  toolbarExtra,
  wrapperClassName,
  contentClassName,
  onRowClick,
}: DataTableProps<T>) {
  const [query, setQuery] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [size, setSize] = React.useState(
    pageSize > 0 ? pageSize : DEFAULT_SIZE,
  );

  const filtered = React.useMemo(() => {
    if (!searchable) return rows;
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) => {
      if (searchFilter) return searchFilter(row, q);
      return columns.some((column) => {
        const text =
          column.searchValue?.(row) ??
          String((row as Record<string, unknown>)[column.key] ?? "");
        return text.toLowerCase().includes(q);
      });
    });
  }, [rows, query, searchable, searchFilter, columns]);

  const paginationOn = pageSize !== 0 && filtered.length > 0;
  const totalPages = paginationOn
    ? Math.max(1, Math.ceil(filtered.length / size))
    : 1;
  // halaman aman: bila data menyusut, jangan jatuh ke halaman kosong
  const safePage = Math.min(page, totalPages);
  const paged = paginationOn
    ? filtered.slice((safePage - 1) * size, safePage * size)
    : filtered;
  const rangeStart = filtered.length === 0 ? 0 : (safePage - 1) * size + 1;
  const rangeEnd = paginationOn
    ? Math.min(safePage * size, filtered.length)
    : filtered.length;

  return (
    <div className={wrapperClassName}>
      {searchable && (
        <div className="flex flex-wrap items-center gap-2 px-0 pb-3">
          <div className="relative w-full sm:w-64">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder={searchPlaceholder}
              className="pl-9"
            />
          </div>
          {toolbarExtra && (
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {toolbarExtra}
            </div>
          )}
        </div>
      )}

      <div
        className={cn("overflow-hidden rounded-lg border", contentClassName)}
      >
        <Table wrapperClassName="max-h-[560px] overflow-y-auto">
          <TableHeader className="sticky top-0 z-10 bg-card">
            <TableRow>
              {columns.map((column) => (
                <TableHead key={column.key} className={column.headClassName}>
                  {column.header}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: loadingRows }).map((_, i) => (
                <TableRow key={`loading-${i}`}>
                  {columns.map((column) => (
                    <TableCell key={column.key} className={column.className}>
                      <div className="h-4 w-full animate-pulse rounded bg-muted" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : paged.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-32 text-center"
                >
                  <p className="text-sm font-medium">{emptyTitle}</p>
                  {emptyDescription && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {emptyDescription}
                    </p>
                  )}
                </TableCell>
              </TableRow>
            ) : (
              paged.map((row, index) => (
                <TableRow
                  key={rowKey(row)}
                  className={cn(onRowClick && "cursor-pointer")}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                >
                  {columns.map((column) => (
                    <TableCell key={column.key} className={column.className}>
                      {column.render
                        ? column.render(row, index)
                        : String(
                            (row as Record<string, unknown>)[column.key] ?? "",
                          )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {paginationOn && filtered.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 text-xs text-muted-foreground">
          <p>
            Menampilkan{" "}
            <span className="font-semibold text-foreground">
              {rangeStart}–{rangeEnd}
            </span>{" "}
            dari{" "}
            <span className="font-semibold text-foreground">
              {filtered.length}
            </span>{" "}
            baris
          </p>
          <div className="flex items-center gap-2">
            <Select
              value={String(size)}
              onValueChange={(v) => {
                setSize(Number(v));
                setPage(1);
              }}
            >
              <SelectTrigger size="sm" className="w-[92px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pageSizeOptions.map((option) => (
                  <SelectItem key={option} value={String(option)}>
                    {option} / hal
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="tabular-nums">
              Hal. {safePage} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="icon-sm"
              disabled={safePage <= 1}
              aria-label="Halaman sebelumnya"
              onClick={() => setPage(safePage - 1)}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              disabled={safePage >= totalPages}
              aria-label="Halaman berikutnya"
              onClick={() => setPage(safePage + 1)}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
