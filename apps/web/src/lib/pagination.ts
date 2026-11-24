/**
 * Core library pagination & pencarian — standar untuk SEMUA tabel transaksi.
 *
 * Pola pakai (baca data berelasi dulu, lalu paging/filter di memori — dataset
 * mockup ratusan baris):
 *
 *   const rows = useQuery({ queryKey: ["book", "reservations"], queryFn: fetchReservations });
 *   const paged = usePaged(rows.data, {
 *     search, pageSize: 10,
 *     searchFields: (r) => [r.code, r.guestName, r.guestPhone],
 *   });
 *   // paged.rows, paged.total, paged.pageCount, paged.page, paged.setPage
 *
 * Murni fungsi (tanpa React) sehingga bisa dipakai di lapisan api juga.
 */

/* ================================================================== */
/* Konfigurasi ukuran halaman — standar seluruh aplikasi               */
/* ================================================================== */

/** Opsi ukuran halaman yang ditawarkan di select pager. */
export const PAGE_SIZE_OPTIONS = [20, 50, 100, 200] as const;

/** Ukuran halaman bawaan bila pemanggil tidak menentukan. */
export const DEFAULT_PAGE_SIZE: number = 20;

export interface PagedResult<T> {
  /** Baris halaman aktif (hasil filter + urut). */
  rows: T[];
  /** Total baris setelah filter (sebelum paging). */
  total: number;
  /** Halaman aktif (1-based, sudah dinormalisasi). */
  page: number;
  pageSize: number;
  pageCount: number;
}

export type SearchFieldGetter<T> = (
  item: T,
) => Array<string | number | undefined | null>;

/** Halaman 1-based yang valid (clamp 1..max(1, pageCount)). */
export function normalizePage(page: number, pageCount: number): number {
  const max = Math.max(1, pageCount);
  if (!Number.isFinite(page) || page < 1) return 1;
  return Math.min(page, max);
}

/**
 * Filter pencarian: case-insensitive, cocok sebagian di salah satu field.
 * Field angka ikut disearch (dicocokkan sebagai string).
 */
export function searchRows<T>(
  rows: T[],
  search: string | undefined,
  fields: SearchFieldGetter<T>,
): T[] {
  const q = (search ?? "").trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((item) =>
    fields(item).some((v) => v != null && String(v).toLowerCase().includes(q)),
  );
}

/** Potong baris ter-filter menjadi satu halaman. */
export function paginate<T>(
  rows: T[],
  page: number,
  pageSize: number,
): PagedResult<T> {
  const size = Math.max(1, pageSize);
  const pageCount = Math.max(1, Math.ceil(rows.length / size));
  const current = normalizePage(page, pageCount);
  const start = (current - 1) * size;
  return {
    rows: rows.slice(start, start + size),
    total: rows.length,
    page: current,
    pageSize: size,
    pageCount,
  };
}

/** Gabungan filter pencarian + paging (urutan panggilan yang benar). */
export function pagedSearch<T>(
  rows: T[],
  opts: {
    page: number;
    pageSize: number;
    search?: string;
    searchFields: SearchFieldGetter<T>;
  },
): PagedResult<T> {
  const filtered = searchRows(rows, opts.search, opts.searchFields);
  return paginate(filtered, opts.page, opts.pageSize);
}

/** Info rentang baris tampilan, mis. "1–10 dari 47" (untuk footer tabel). */
export function pageRangeLabel(p: PagedResult<unknown>): string {
  if (p.total === 0) return "0 data";
  const from = (p.page - 1) * p.pageSize + 1;
  const to = Math.min(p.page * p.pageSize, p.total);
  return `${from}–${to} dari ${p.total}`;
}
