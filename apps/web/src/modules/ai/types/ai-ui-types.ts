/**
 * Konstanta NON-UI bersama komponen ai-ui — pemetaan warna badge kosakata
 * status yang dipakai ≥2 fitur (model, persona, pengetahuan; pola wa-ui).
 * Tanpa React, tanpa hook, tanpa JSX.
 *
 * Label ramah SELALU dari paket (`LABEL_*` di @nexierp/schemas) — file ini
 * hanya memetakan status → varian warna Badge (ui/badge). Peta milik SATU
 * fitur (status konfigurasi provider, hasil panggilan) hidup di
 * `types/<fitur>-types.ts` masing-masing — feature-local dulu.
 */

/** Varian warna Badge (cermin variant cva `components/ui/badge`). */
export type VarianBadgeAi =
  | "default"
  | "secondary"
  | "destructive"
  | "outline"
  | "success"
  | "warning"
  | "info";

/* Kosakata paket (type-only) untuk kunci peta — tidak ada mirror nilai. */
import type { StatusAktifAi } from "@nexierp/schemas";

/** Status AKTIF/NONAKTIF (model, persona, pengetahuan — STATUS_AKTIF_AI). */
export const PETA_WARNA_AKTIF_AI: Record<StatusAktifAi, VarianBadgeAi> = {
  AKTIF: "success",
  NONAKTIF: "secondary",
};
