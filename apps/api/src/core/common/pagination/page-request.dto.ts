import { DomainError } from "../errors/domain.error";

/** Arah pengurutan. */
export type SortDir = "asc" | "desc";

/** Satu kriteria sort hasil parse query `sort=-created_at`. */
export interface PageSort {
  field: string;
  dir: SortDir;
}

/**
 * Hasil parse query pagination seragam (konvensi §6):
 * `?page&limit&sort=-created_at&filter[status]=draft`
 */
export interface ParsedPageRequest {
  page: number;
  limit: number;
  /** `(page - 1) * limit` — siap dipakai drizzle/SQL. */
  offset: number;
  sort?: PageSort;
  /** Filter flat `key → value` string (dari `filter[key]=value`). */
  filters: Record<string, string>;
}

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 200;

/** Karakter yang diizinkan pada nama field sort — anti-injection di ORDER BY. */
const SORT_FIELD_RE = /^[A-Za-z_][A-Za-z0-9_.]*$/;
/** Key filter: `filter[status]` datang FLAT dari Fastify (key literal, bukan nested). */
const FILTER_KEY_RE = /^filter\[(.+)\]$/;

const RESERVED_KEYS = new Set(["page", "limit", "sort"]);

function parsePositiveInt(
  raw: unknown,
  field: string,
  fallback: number,
): number {
  if (raw === undefined || raw === null || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw DomainError.validation([
      { field, message: `Harus bilangan bulat >= 1 (diterima: ${JSON.stringify(raw)}).` },
    ]);
  }
  return value;
}

function parseSort(raw: unknown): PageSort | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "string") {
    throw DomainError.validation([{ field: "sort", message: "Harus string, mis. `-created_at`." }]);
  }
  const dir: SortDir = raw.startsWith("-") ? "desc" : "asc";
  const field = raw.startsWith("-") || raw.startsWith("+") ? raw.slice(1) : raw;
  if (!field || !SORT_FIELD_RE.test(field)) {
    throw DomainError.validation([
      { field: "sort", message: `Nama field sort tidak valid: ${JSON.stringify(raw)}.` },
    ]);
  }
  return { field, dir };
}

/** Nilai query scalar/array → string filter flat. */
function coerceFilterValue(value: unknown): string {
  if (Array.isArray(value)) {
    // Fastify: `filter[a]=1&filter[a]=2` → array → konvensi list "1,2" (IN).
    return value.map((v) => String(v).trim()).join(",");
  }
  return String(value).trim();
}

/**
 * Parser query pagination seragam untuk Fastify (query FLAT: `filter[status]`
 * datang sebagai key literal `filter[status]`, bukan object nested).
 *
 * Aturan:
 * - `page` default 1, `limit` default 20, `limit` > 200 di-clamp ke 200.
 * - `page`/`limit` tidak valid → 400 VAL-400 (field issues).
 * - `sort` = `-created_at` (desc) | `created_at` / `+created_at` (asc);
 *   nama field dibatasi `[A-Za-z_][A-Za-z0-9_.]*`.
 * - `filter[key]=value` → `filters[key]`; key `filter` berupa object (bila
 *   parser qs nested dipakai) ikut di-flatten; selain key reserved
 *   (`page|limit|sort`) juga dimasukkan ke `filters` agar query gaya
 *   `?status=draft` (contoh §6) tetap bekerja.
 */
export class PageRequest implements ParsedPageRequest {
  readonly page: number;
  readonly limit: number;
  readonly offset: number;
  readonly sort?: PageSort;
  readonly filters: Record<string, string>;

  private constructor(parsed: ParsedPageRequest) {
    this.page = parsed.page;
    this.limit = parsed.limit;
    this.offset = parsed.offset;
    this.sort = parsed.sort;
    this.filters = parsed.filters;
  }

  static fromQuery(query: unknown): PageRequest {
    const q = (query ?? {}) as Record<string, unknown>;

    const page = parsePositiveInt(q.page, "page", DEFAULT_PAGE);
    let limit = parsePositiveInt(q.limit, "limit", DEFAULT_LIMIT);
    if (limit > MAX_LIMIT) limit = MAX_LIMIT;

    const sort = parseSort(q.sort);

    const filters: Record<string, string> = {};
    for (const [rawKey, value] of Object.entries(q)) {
      const bracket = FILTER_KEY_RE.exec(rawKey);
      if (bracket) {
        const key = bracket[1].trim();
        if (key) filters[key] = coerceFilterValue(value);
        continue;
      }
      if (rawKey === "filter" && value !== null && typeof value === "object" && !Array.isArray(value)) {
        // Defensif: parser query nested (qs) → `{ filter: { status: 'draft' } }`.
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
          filters[k.trim()] = coerceFilterValue(v);
        }
        continue;
      }
      if (!RESERVED_KEYS.has(rawKey)) {
        filters[rawKey] = coerceFilterValue(value);
      }
    }

    return new PageRequest({ page, limit, offset: (page - 1) * limit, sort, filters });
  }

  /** Bentuk polos (JSON-able) — memudahkan logging/pipe. */
  toJSON(): ParsedPageRequest {
    return { page: this.page, limit: this.limit, offset: this.offset, sort: this.sort, filters: { ...this.filters } };
  }
}
