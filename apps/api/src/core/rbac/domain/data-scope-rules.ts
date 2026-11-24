/**
 * Aturan murni data-scope — keputusan & konversi nilai TANPA I/O
 * (boundary kind domain/: tanpa Nest, tanpa Drizzle, tanpa DB).
 *
 * Dipakai `DataScopeService` (evaluator) dan `DataScopeRepository`
 * (perakitan predicate whitelist).
 */
import type { DataScopeDecision } from "@/core/rbac/types/rbac-types";

/**
 * Konversi hasil evaluator (`string[] | null`) → keputusan tiga-mode.
 * Nilai dikonversi numerik (kolom target bigint/integer PK); nilai
 * non-numerik dibuang — habis semua → DENY_ALL (bukan fail-open).
 */
export function dataScopeDecision(values: string[] | null): DataScopeDecision {
  if (values == null) return { mode: "SEMUA" }; // fail-open — tanpa batasan
  const ids: number[] = [];
  for (const v of values) {
    const n = Number(v);
    if (Number.isFinite(n)) ids.push(n);
  }
  if (ids.length === 0) return { mode: "DENY_ALL" }; // dikonfigurasi tanpa nilai
  return { mode: "DAFTAR", ids };
}

/**
 * Konversi nilai varchar `core_scope_values` → tipe kolom pemetaan:
 * kolom numerik (bigint/integer PK) → Number; lainnya (PK varchar/kode/uuid)
 * → teks apa adanya. Nilai non-numerik pada kolom numerik dibuang (NaN).
 *
 * MURNI — I/O jadi parameter (AGENTS.md "Domain murni"): keputusan numerik
 * (`dataType` kolom drizzle) di-resolve pemanggil dari pemetaan
 * `SCOPE_COLUMN_MAP` (repositories/data-scope.repository.ts); nilai yang
 * dibuang dilaporkan lewat callback `onBuang` — logging Nest milik pemanggil.
 */
export function coerceScopeValues(
  scopeKey: string,
  numeric: boolean,
  values: string[],
  onBuang?: (scopeKey: string, value: string) => void,
): Array<string | number> {
  if (!numeric) return values;
  const out: number[] = [];
  for (const v of values) {
    const n = Number(v);
    if (Number.isFinite(n)) out.push(n);
    else onBuang?.(scopeKey, v);
  }
  return out;
}
