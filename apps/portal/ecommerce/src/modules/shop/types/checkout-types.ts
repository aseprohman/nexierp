/**
 * Tipe KOMPOSISI UI fitur checkout — BUKAN mirror domain (semua tipe view &
 * input tetap dari @nexierp/schemas). Di sini hanya bentuk state lokal
 * stepper, pilihan opsi kirim, dan konstanta estimasi berat.
 */

import type { EcomOpsiKirimView, EcomAlamatView } from "@nexierp/schemas";

/** Nomor langkah checkout — 1 Alamat, 2 Pengiriman, 3 Konfirmasi. */
export type LangkahCheckout = 1 | 2 | 3;

/** Alamat kirim yang dibentuk langkah 1 — sumber payload ecomCheckoutSchema. */
export interface AlamatKirimState {
  penerima: string;
  telepon: string;
  alamatKirim: string;
  /** Rantai wilayah lengkap — mengisi kaskade provinsi→kelurahan otomatis. */
  idCoreProvinsi: number | null;
  idCoreKota: number | null;
  idCoreKecamatan: number | null;
  idCoreKelurahanKirim: number | null;
  kodePosKirim: string | null;
  /** Label rantai wilayah terpilih (tampilan). */
  rantaiWilayah: string | null;
}

/** Opsi kurir terpilih dari hasil kalkulasi ongkir. */
export type OpsiKirimItem = EcomOpsiKirimView["opsi"][number];

export interface OpsiKirimTerpilih {
  kalkulasiRef: string;
  opsiRef: string;
  kodeKurir: string;
  kodeLayanan: string;
}

/**
 * Estimasi berat per item (gram) — FALLBACK bila master INV tak punya berat
 * (beratGram null). EcomKeranjangItemView kini mengekspos beratGram asli
 * (inv_produk.berat_gram via SKU item/katalog) — server juga memakainya
 * saat menghitung ongkir (Σ sama dengan aturan D-09).
 */
export const ESTIMASI_BERAT_GRAM_PER_ITEM = 1000;

/** Berat total murni dari item keranjang (Σ qty × beratGram asli/fallback). */
export function beratGramTotal(
  items: { qty: number; beratGram?: number | null }[],
): number {
  return Math.max(
    1,
    items.reduce(
      (sum, i) => sum + i.qty * (i.beratGram ?? ESTIMASI_BERAT_GRAM_PER_ITEM),
      0,
    ),
  );
}

/** Label berat untuk tampilan ongkir — "2,4 kg" (1 desimal id-ID). */
export function beratKgLabel(beratGram: number): string {
  return `${(beratGram / 1000).toLocaleString("id-ID", {
    maximumFractionDigits: 2,
  })} kg`;
}

/** Label berat per produk/baris — "< 1 kg → 190 g", sisanya "2,4 kg". */
export function beratGramLabel(beratGram: number): string {
  return beratGram < 1000
    ? `${beratGram.toLocaleString("id-ID")} g`
    : beratKgLabel(beratGram);
}

/** Alamat tersimpan → state alamat kirim (kaskade wilayah ikut terpraisi). */
export function alamatKeState(a: EcomAlamatView): AlamatKirimState {
  return {
    penerima: a.penerima,
    telepon: a.telepon ?? "",
    alamatKirim: a.alamatLengkap,
    idCoreProvinsi: a.idCoreProvinsi,
    idCoreKota: a.idCoreKota,
    idCoreKecamatan: a.idCoreKecamatan,
    idCoreKelurahanKirim: a.idCoreKelurahan,
    kodePosKirim: a.kodePos,
    rantaiWilayah: [a.kelurahanNama, a.kecamatanNama, a.kotaNama, a.provinsiNama]
      .filter(Boolean)
      .join(", "),
  };
}
