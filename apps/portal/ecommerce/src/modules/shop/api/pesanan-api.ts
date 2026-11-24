/**
 * API PESANAN (fitur checkout, pembayaran, pesanan, review) — SATU-SATUNYA
 * jalur HTTP pesanan ECOM. Tipe dari @nexierp/schemas/ecom; bentuk input
 * mengikuti schema zod (ecomOngkirHitungSchema, ecomCheckoutSchema,
 * ecomPesananBatalSchema, ecomBuktiTransferSchema, ecomRefundAjukanSchema,
 * ecomKonfirmasiTerimaSchema, ecomReviewBuatSchema).
 */

import { apiGet, apiPost } from "@/lib/api-client";
import type {
  EcomChannelBayarView,
  EcomOpsiKirimView,
  EcomPembayaranGatewayView,
  EcomPesananRiwayatView,
  EcomPesananWebView,
  EcomUlasanPesananView,
} from "@nexierp/schemas";

export const pesananPaths = {
  ongkir: () => "/ecom/ongkir/hitung",
  channelBayar: () => "/ecom/checkout/channel-bayar",
  checkout: () => "/ecom/checkout",
  pembayaranGateway: (nomor: string) =>
    `/ecom/pesanan/${encodeURIComponent(nomor)}/pembayaran`,
  list: (page: number, limit = 10) => `/ecom/pesanan?page=${page}&limit=${limit}`,
  detail: (nomor: string) => `/ecom/pesanan/${encodeURIComponent(nomor)}`,
  riwayat: (nomor: string) =>
    `/ecom/pesanan/${encodeURIComponent(nomor)}/riwayat`,
  ulasan: (nomor: string) =>
    `/ecom/pesanan/${encodeURIComponent(nomor)}/ulasan`,
  batal: (nomor: string) => `/ecom/pesanan/${encodeURIComponent(nomor)}/batal`,
  konfirmasiTerima: (nomor: string) =>
    `/ecom/pesanan/${encodeURIComponent(nomor)}/konfirmasi-terima`,
  buktiTransfer: (nomor: string) =>
    `/ecom/pesanan/${encodeURIComponent(nomor)}/bukti-transfer`,
  refund: (nomor: string) => `/ecom/pesanan/${encodeURIComponent(nomor)}/refund`,
  review: () => "/ecom/review",
} as const;

/* ------------------------------- Ongkir ----------------------------------- */

/** Hitung ongkir SHP live — input ecomOngkirHitungSchema. */
export async function ongkirHitung(input: {
  idCoreKelurahanKirim: number;
  beratGramTotal: number;
}): Promise<EcomOpsiKirimView> {
  return apiPost<EcomOpsiKirimView>(pesananPaths.ongkir(), input);
}

/* ------------------------------- Checkout --------------------------------- */

/** Channel bayar GATEWAY — channel AKTIF konfigurasi AKTIF (CFG-PGW-01);
 * kosong = gateway tak tersedia (UI menyembunyikan opsi). */
export async function channelBayarList(): Promise<EcomChannelBayarView[]> {
  const env = await apiGet<EcomChannelBayarView[]>(pesananPaths.channelBayar());
  return Array.isArray(env) ? env : [];
}

/** Buat pesanan web — input ecomCheckoutSchema; balik pesanan web.
 *  `idPgwChannel` = pilihan channel GATEWAY pembeli (absen → server
 *  memilih channel AKTIF pertama — fallback klien lama). */
export async function checkoutBuat(input: {
  penerima: string;
  telepon: string;
  alamatKirim: string;
  idCoreKelurahanKirim: number;
  kodePosKirim?: string | null;
  kalkulasiRef: string;
  opsiRef: string;
  kodeKurir: string;
  kodeLayanan: string;
  metodeBayar: "GATEWAY" | "TRANSFER_MANUAL";
  idPgwChannel?: number | null;
  poinDitukar: number;
  catatan?: string | null;
}): Promise<EcomPesananWebView> {
  return apiPost<EcomPesananWebView>(pesananPaths.checkout(), {
    ...input,
    kodePosKirim: input.kodePosKirim || undefined,
    catatan: input.catatan || undefined,
  });
}

/* ------------------------------- Checkout --------------------------------- */

/** Layar bayar GATEWAY milik pesanan — VA/QRIS generated vendor (BR03). */
export async function pembayaranGateway(nomor: string): Promise<EcomPembayaranGatewayView> {
  return apiGet<EcomPembayaranGatewayView>(pesananPaths.pembayaranGateway(nomor));
}

/* -------------------------------- Pesanan --------------------------------- */

export async function pesananList(
  page = 1,
): Promise<{ data: EcomPesananWebView[]; total: number; totalPages: number }> {
  const env = await apiGet<EcomPesananWebView[]>(pesananPaths.list(page));
  const arr = Array.isArray(env) ? env : [];
  return { data: arr, total: arr.length, totalPages: 1 };
}

export async function pesananDetail(nomor: string): Promise<EcomPesananWebView> {
  return apiGet<EcomPesananWebView>(pesananPaths.detail(nomor));
}

export async function pesananRiwayat(
  nomor: string,
): Promise<EcomPesananRiwayatView[]> {
  const data = await apiGet<EcomPesananRiwayatView[]>(pesananPaths.riwayat(nomor));
  return Array.isArray(data) ? data : [];
}

/** Ulasan milik pesanan (BR03) — kartu baca di detail; pasangan flag sudahDiulas. */
export async function pesananUlasan(
  nomor: string,
): Promise<EcomUlasanPesananView[]> {
  const data = await apiGet<EcomUlasanPesananView[]>(pesananPaths.ulasan(nomor));
  return Array.isArray(data) ? data : [];
}

/* ----------------------------- Aksi pesanan -------------------------------- */

/** Batal — input ecomPesananBatalSchema {version, alasanBatal}. */
export async function pesananBatal(nomor: string, input: {
  version: number;
  alasanBatal: string;
}): Promise<EcomPesananWebView> {
  return apiPost<EcomPesananWebView>(pesananPaths.batal(nomor), input);
}

/** Konfirmasi terima — input ecomKonfirmasiTerimaSchema {version}. */
export async function pesananKonfirmasiTerima(
  nomor: string,
  version: number,
): Promise<EcomPesananWebView> {
  return apiPost<EcomPesananWebView>(pesananPaths.konfirmasiTerima(nomor), {
    version,
  });
}

/** Kirim bukti transfer — input ecomBuktiTransferSchema. */
export async function pesananKirimBukti(nomor: string, input: {
  buktiFileId: number;
  referensiBank?: string | null;
}): Promise<EcomPesananWebView> {
  return apiPost<EcomPesananWebView>(pesananPaths.buktiTransfer(nomor), {
    buktiFileId: input.buktiFileId,
    ...(input.referensiBank ? { referensiBank: input.referensiBank } : {}),
  });
}

/** Ajukan refund — input ecomRefundAjukanSchema. */
export async function pesananRefund(nomor: string, input: {
  alasan: string;
  itemAlasan?: string | null;
}): Promise<EcomPesananWebView> {
  return apiPost<EcomPesananWebView>(pesananPaths.refund(nomor), {
    alasan: input.alasan,
    ...(input.itemAlasan ? { itemAlasan: input.itemAlasan } : {}),
  });
}

/** Tulis ulasan — input ecomReviewBuatSchema. */
export async function reviewBuat(input: {
  nomorPesanan: string;
  slugProduk: string;
  rating: number;
  isi: string;
}): Promise<void> {
  await apiPost(pesananPaths.review(), input);
}
