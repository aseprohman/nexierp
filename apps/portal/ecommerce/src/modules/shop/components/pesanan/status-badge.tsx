/**
 * Badge status pesanan — peta status → label & warna (label dari
 * LABEL_STATUS_PESANAN_WEB_ECOM satu sumber).
 */

import { Badge } from "@/components/ui/badge";
import { LABEL_STATUS_PESANAN_WEB_ECOM, LABEL_STATUS_BAYAR_ECOM } from "@nexierp/schemas";
import type { StatusPesananWebEcom, StatusBayarEcom } from "@nexierp/schemas";

const VARIAN_STATUS: Record<StatusPesananWebEcom, "amber" | "hijau" | "biru" | "indigo" | "merah" | "netral"> = {
  MENUNGGU_PEMBAYARAN: "amber",
  DIBAYAR: "biru",
  DIPROSES: "indigo",
  DIKIRIM: "biru",
  SELESAI: "hijau",
  DIBATALKAN: "merah",
  REFUND: "netral",
};

export function StatusPesananBadge({ status }: { status: StatusPesananWebEcom }) {
  return <Badge varian={VARIAN_STATUS[status]}>{LABEL_STATUS_PESANAN_WEB_ECOM[status]}</Badge>;
}

const VARIAN_BAYAR: Record<StatusBayarEcom, "amber" | "hijau" | "merah"> = {
  BELUM_BAYAR: "amber",
  TERBAYAR: "hijau",
  REFUNDED: "merah",
};

export function StatusBayarBadge({ status }: { status: StatusBayarEcom }) {
  return (
    <Badge varian={VARIAN_BAYAR[status]}>
      Bayar: {LABEL_STATUS_BAYAR_ECOM[status]}
    </Badge>
  );
}
