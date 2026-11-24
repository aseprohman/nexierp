/**
 * Konstanta NON-UI fitur PROVIDER AI — pemetaan warna badge status
 * konfigurasi (DRAFT slate/DIUJI amber/AKTIF emerald/DINONAKTIFKAN zinc →
 * varian Badge repo). Label ramah SELALU dari paket
 * (LABEL_STATUS_KONFIGURASI_AI) — file ini hanya memetakan status → warna.
 */
import type { StatusKonfigurasiAi } from "@nexierp/schemas";

import type { VarianBadgeAi } from "@/modules/ai/types/ai-ui-types";

/** Status konfigurasi provider: draf → diuji → aktif/dinonaktifkan. */
export const PETA_WARNA_STATUS_KONFIG_AI: Record<StatusKonfigurasiAi, VarianBadgeAi> = {
  DRAFT: "secondary",
  DIUJI: "warning",
  AKTIF: "success",
  DINONAKTIFKAN: "outline",
};
