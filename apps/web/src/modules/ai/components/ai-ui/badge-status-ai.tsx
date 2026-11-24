"use client";

/**
 * Badge generik status AI — SATU fungsi tampilan untuk kosakata status modul
 * (status konfigurasi provider, status aktif model/persona/pengetahuan,
 * hasil panggilan, environment). Pemetaan warna = PETA_WARNA_* dari
 * `@/modules/ai/types/*-types`; label ramah = LABEL_* dari paket
 * `@nexierp/schemas` — keduanya dioper PEMAKAI via props, komponen ini
 * tidak mengunci kosakata.
 *
 * Pemakaian:
 *   <BadgeStatusAi status={row.status} petaWarna={PETA_WARNA_STATUS_KONFIG_AI}
 *     label={LABEL_STATUS_KONFIGURASI_AI[row.status]} />
 */
import { Badge } from "@/components/ui/badge";
import type { VarianBadgeAi } from "@/modules/ai/types/ai-ui-types";

export function BadgeStatusAi(props: {
  /** Nilai status mentah (kosakata paket AI, mis. "DIUJI"). */
  status: string;
  /** Pemetaan status → varian warna; status di luar peta = "secondary". */
  petaWarna: Record<string, VarianBadgeAi>;
  /** Label ramah (LABEL_* paket); kosong = status mentah. */
  label?: string;
  className?: string;
}) {
  const variant: VarianBadgeAi = props.petaWarna[props.status] ?? "secondary";
  return (
    <Badge variant={variant} className={props.className}>
      {props.label ?? props.status}
    </Badge>
  );
}
