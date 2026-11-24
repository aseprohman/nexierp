"use client";

/**
 * Badge status modul INV — label ramah dari konstanta `LABEL_*` paket
 * (sumber tunggal kosakata), warna konsisten antar halaman.
 */
import { Badge } from "@/components/ui/badge";
import {
  LABEL_JENIS_GERAKAN,
  LABEL_JENIS_LOKASI,
  LABEL_STATUS_GERAKAN,
  LABEL_STATUS_PENYESUAIAN,
  LABEL_STATUS_MUTASI,
  LABEL_TIPE_PRODUK,
  type JenisGerakan,
  type JenisLokasi,
  type StatusAktif,
  type StatusGerakan,
  type StatusLotSerial,
  type StatusPenyesuaian,
  type StatusLanded,
  type StatusMutasi,
  type TipeProduk,
} from "@nexierp/schemas";

/** Warna badge per kosakata status — satu tone per makna (status = warna). */
export function StatusGerakanBadge({ status }: { status: StatusGerakan }) {
  const map: Record<StatusGerakan, "default" | "secondary" | "success" | "warning" | "info" | "destructive" | "outline"> = {
    DRAFT: "secondary",
    MENUNGGU_STOK: "warning",
    TERJADWAL: "info",
    SEBAGIAN: "warning",
    SELESAI: "success",
    BATAL: "destructive",
  };
  return <Badge variant={map[status]}>{LABEL_STATUS_GERAKAN[status]}</Badge>;
}

export function StatusPenyesuaianBadge({
  status,
}: {
  status: StatusPenyesuaian;
}) {
  const map: Record<StatusPenyesuaian, "default" | "secondary" | "success" | "warning" | "info" | "destructive" | "outline"> = {
    DRAFT: "secondary",
    MENUNGGU_PERSETUJUAN: "warning",
    DISETUJUI: "success",
    DITOLAK: "destructive",
    DIBATALKAN: "outline",
  };
  return <Badge variant={map[status]}>{LABEL_STATUS_PENYESUAIAN[status]}</Badge>;
}

export function StatusLandedBadge({ status }: { status: StatusLanded }) {
  const map: Record<StatusLanded, "default" | "secondary" | "success" | "warning" | "info" | "destructive" | "outline"> = {
    DITERIMA: "info",
    DIALOKASIKAN: "success",
    DITUNDA: "warning",
    DIBATALKAN: "destructive",
  };
  // STATUS_LANDED tanpa LABEL_* di paket — nilai enum sudah ringkas.
  return <Badge variant={map[status]}>{status}</Badge>;
}

export function StatusLotBadge({ status }: { status: StatusLotSerial }) {
  const map: Record<StatusLotSerial, "default" | "secondary" | "success" | "warning" | "info" | "destructive" | "outline"> = {
    AKTIF: "success",
    KEDALUWARSA: "destructive",
    HABIS: "secondary",
  };
  return <Badge variant={map[status]}>{status}</Badge>;
}

export function StatusAktifBadge({ status }: { status: StatusAktif }) {
  return (
    <Badge variant={status === "AKTIF" ? "success" : "secondary"}>
      {status === "AKTIF" ? "Aktif" : "Nonaktif"}
    </Badge>
  );
}

export function TipeProdukBadge({ tipe }: { tipe: TipeProduk }) {
  const map: Record<TipeProduk, "default" | "secondary" | "info"> = {
    BARANG: "default",
    JASA: "info",
    BAHAN: "secondary",
  };
  return <Badge variant={map[tipe]}>{LABEL_TIPE_PRODUK[tipe]}</Badge>;
}

export function JenisLokasiBadge({ jenis }: { jenis: JenisLokasi }) {
  const map: Record<JenisLokasi, "default" | "secondary" | "success" | "warning" | "info" | "destructive" | "outline"> = {
    INTERNAL: "default",
    VENDOR: "secondary",
    CUSTOMER: "info",
    PRODUKSI: "warning",
    SCRAP: "destructive",
  };
  return <Badge variant={map[jenis]}>{LABEL_JENIS_LOKASI[jenis]}</Badge>;
}

export function JenisGerakanBadge({ jenis }: { jenis: JenisGerakan }) {
  return <Badge variant="outline">{LABEL_JENIS_GERAKAN[jenis]}</Badge>;
}

export function StatusMutasiBadge({ status }: { status: StatusMutasi }) {
  const map: Record<StatusMutasi, "default" | "secondary" | "success" | "warning" | "info" | "destructive" | "outline"> = {
    DRAFT: "secondary",
    MENUNGGU_PERSETUJUAN: "warning",
    DISETUJUI: "info",
    DITOLAK: "destructive",
    DIBATALKAN: "outline",
    SELESAI: "success",
  };
  return <Badge variant={map[status]}>{LABEL_STATUS_MUTASI[status]}</Badge>;
}
