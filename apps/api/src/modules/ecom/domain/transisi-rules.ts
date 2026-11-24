/**
 * Aturan MURNI transisi status modul ECOM — peta §4.2 blueprint
 * `docs/analisa-modul-ecom-v3.md` (tanpa Nest/Drizzle; I/O jadi parameter).
 * Kode error dipakai lewat `domain/errors.ts` di lapisan service.
 */
import type { KejadianPesananEcom, StatusPesananWebEcom } from "@nexierp/schemas";

/* ------------------------------------------------------------------ */
/* Pesanan web (§4.2)                                                  */
/* ------------------------------------------------------------------ */

/** Peta keberadaan transisi sah pesanan web — sumber §4.2 (peta eksplisit). */
const TRANSISI_PESANAN: Record<StatusPesananWebEcom, readonly StatusPesananWebEcom[]> = {
  MENUNGGU_PEMBAYARAN: ["DIBAYAR", "DIBATALKAN"],
  DIBAYAR: ["DIPROSES", "DIBATALKAN", "REFUND"],
  DIPROSES: ["DIKIRIM", "DIBATALKAN", "REFUND"],
  DIKIRIM: ["SELESAI", "REFUND"],
  SELESAI: [],
  DIBATALKAN: [],
  REFUND: [],
};

/** Status terminal — tidak ada transisi keluar. */
export function apakahTerminal(status: StatusPesananWebEcom): boolean {
  return TRANSISI_PESANAN[status].length === 0;
}

/** Boleh transisi `dari → ke` (monoton peta §4.2; sama = no-op diabaikan). */
export function bolehTransisi(dari: StatusPesananWebEcom, ke: StatusPesananWebEcom): boolean {
  if (dari === ke) return true;
  return TRANSISI_PESANAN[dari]?.includes(ke) ?? false;
}

/** Pembatalan mandiri pembeli — hanya sebelum DIPROSES (bukan terminal). */
export function bolehBatalPembeli(status: StatusPesananWebEcom): boolean {
  return status === "MENUNGGU_PEMBAYARAN" || status === "DIBAYAR";
}

/** Refund — hanya dari DIBAYAR/DIPROSES (§4.2; DIKIRIM setelah retur INV/ACC). */
export function bolehRefund(status: StatusPesananWebEcom): boolean {
  return status === "DIBAYAR" || status === "DIPROSES";
}

/** Konversi SO (M14) hanya dari DIBAYAR (ECOM-BR08). */
export function bolehKonversiSo(status: StatusPesananWebEcom, sudahTerbentuk: boolean): boolean {
  return status === "DIBAYAR" && !sudahTerbentuk;
}

/** Naikkan status pesanan web via M24/M56 — turun/sama diabaikan (BR12-parasit). */
export function bolehNaikPesanan(dari: StatusPesananWebEcom, ke: StatusPesananWebEcom): boolean {
  return dari !== ke && TRANSISI_PESANAN[dari]?.includes(ke) === true;
}

/** Kejadian timeline untuk transisi (label map LABEL_KEJADIAN_PESANAN_ECOM). */
export function kejadianUntukTransisi(ke: StatusPesananWebEcom): KejadianPesananEcom | null {
  switch (ke) {
    case "DIBAYAR":
      return "DIBAYAR";
    case "DIPROSES":
      return "DIPROSES";
    case "DIKIRIM":
      return "DIKIRIM";
    case "SELESAI":
      return "SELESAI";
    case "DIBATALKAN":
      return "DIBATALKAN";
    case "REFUND":
      return "REFUND_DISETUJUI";
    default:
      return null;
  }
}

/* ------------------------------------------------------------------ */
/* Katalog & keranjang                                                 */
/* ------------------------------------------------------------------ */

/** Lifecycle katalog (DRAFT → PUBLIK ↔ TERSEMBUNYI → DIHENTIKAN). */
const TRANSISI_KATALOG: Record<string, readonly string[]> = {
  DRAFT: ["PUBLIK", "TERSEMBUNYI", "DIHENTIKAN"],
  PUBLIK: ["TERSEMBUNYI", "DIHENTIKAN"],
  TERSEMBUNYI: ["PUBLIK", "DIHENTIKAN"],
  DIHENTIKAN: [],
};

/** Aksi tampil katalog admin → target status; `false` bila tidak sah. */
export function bolehTransisiKatalog(dari: string, ke: string): boolean {
  if (dari === ke) return false;
  return TRANSISI_KATALOG[dari]?.includes(ke) === true;
}

/** Katalog tampil di storefront HANYA PUBLIK (ECOM-BR06). */
export function tampilStorefront(status: string, deletedAt: unknown): boolean {
  return status === "PUBLIK" && deletedAt == null;
}

/* ------------------------------------------------------------------ */
/* Flash sale & kupon                                                  */
/* ------------------------------------------------------------------ */

/** Kupon berlaku: AKTIF, dalam periode (NULL = tak dibatasi), kuota sisa. */
export function kuponLayak(
  kupon: {
    status: string;
    periodeMulai: string | null;
    periodeBerakhir: string | null;
    kuotaTotal: number | null;
    kuotaTerpakai: number;
  },
  hariIni: string,
): boolean {
  if (kupon.status !== "AKTIF") return false;
  if (kupon.periodeMulai != null && hariIni < kupon.periodeMulai) return false;
  if (kupon.periodeBerakhir != null && hariIni > kupon.periodeBerakhir) return false;
  if (kupon.kuotaTotal != null && kupon.kuotaTerpakai >= kupon.kuotaTotal) return false;
  return true;
}

/* ------------------------------------------------------------------ */
/* Status event M52 (PGW)                                              */
/* ------------------------------------------------------------------ */

/** Keputusan event M52: DIBAYAR → terbayarkan; GAGAL/KADALUARSA/DIBATALKAN → catat. */
export function jenisEventPgw(status: string): "DIBAYAR" | "GAGAL" | "TAK_DIKENAL" {
  if (status === "DIBAYAR") return "DIBAYAR";
  if (status === "GAGAL" || status === "KADALUARSA" || status === "DIBATALKAN") return "GAGAL";
  return "TAK_DIKENAL";
}
