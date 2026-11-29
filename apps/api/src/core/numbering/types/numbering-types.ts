/**
 * Tipe penomoran dokumen kernel — murni (tanpa Nest, tanpa Drizzle).
 */

/** Opsi pemakaian nomor. */
export interface NumberingOptions {
  /** Prefix bila baris counter BELUM ada (insert-if-missing). */
  prefix?: string;
  /** Lebar digit bila baris counter belum ada (default 4). */
  padding?: number;
  /** Pemisah prefix–nomor (default otomatis — lihat doc header service). */
  joiner?: string;
  /** Basis render template `{MMyy}` (default now — dipakai unit test). */
  now?: Date;
}

/** Baris counter hasil alokasi. */
export interface NumberAllocation {
  seq: number;
  prefix: string;
  padding: number;
}
