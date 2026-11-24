import { asc, desc, type AnyColumn, type SQL } from "drizzle-orm";
import { DomainError } from "../errors/domain.error";
import type { ParsedPageRequest } from "./page-request.dto";

/** Peta `field query → kolom drizzle` — WAJIB disediakan caller (whitelist kolom). */
export type SortColumnMap = Record<string, AnyColumn | SQL>;

/** Argumen orderBy siap spread ke query drizzle: `.orderBy(...bounds.orderBy)`. */
export interface DrizzlePageBounds {
  limit: number;
  offset: number;
  orderBy: SQL[];
}

/**
 * Ubah `ParsedPageRequest` menjadi `{ limit, offset, orderBy }` siap pakai
 * untuk drizzle. Mapping `field → kolom` dilakukan caller lewat `columns`
 * (whitelist): field sort yang tidak ada di peta → 400 VAL-400, jadi
 * ORDER BY tidak pernah dibangun dari input mentah user.
 *
 * Contoh:
 *   const b = drizzlePageBounds(req, { created_at: items.createdAt, code: items.code });
 *   db.select().from(items).orderBy(...b.orderBy).limit(b.limit).offset(b.offset);
 */
export function drizzlePageBounds(req: ParsedPageRequest, columns?: SortColumnMap): DrizzlePageBounds {
  const orderBy: SQL[] = [];
  if (req.sort) {
    if (!columns) {
      throw DomainError.validation([
        { field: "sort", message: "Sort membutuhkan peta kolom (whitelist) dari caller." },
      ]);
    }
    const column = columns[req.sort.field];
    if (!column) {
      throw DomainError.validation([
        { field: "sort", message: `Field sort tidak dikenal: ${req.sort.field}.` },
      ]);
    }
    orderBy.push(req.sort.dir === "desc" ? desc(column) : asc(column));
  }
  return { limit: req.limit, offset: req.offset, orderBy };
}
