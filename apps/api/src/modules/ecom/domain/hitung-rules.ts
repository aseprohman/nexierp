/**
 * Kalkulasi & rekomputasi MURNI modul ECOM (ECOM-BR05 recompute server-side)
 * — semua angka pesanan/keranjang dihitung ulang dari sumber kebenaran di
 * sini, TIDAK pernah dipercaya dari klien (BR05/BR12/BR14). Tanpa Nest/Drizzle.
 */
import { diskonKuponEcom, poinEarnEcom, poinRedeemCapEcom } from "@nexierp/schemas";

/** Potong uang ke rupiah penuh (uang = numeric 18,4 — nilai belanja bilangan). */
export function rupiah(nilai: number): number {
  return Math.round(nilai);
}

/** Rekap satu baris item keranjang/pesanan. */
export interface ItemHitung {
  qty: number;
  hargaSatuan: number;
}

/** Subtotal dari daftar item (Σ qty × harga). */
export function subtotalDari(items: ItemHitung[]): number {
  return rupiah(items.reduce((acc, i) => acc + i.qty * i.hargaSatuan, 0));
}

/** Angka CFG string → number ≥ 0 (fallback default). */
export function angkaCfg(raw: string | null | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** Rekap total keranjang (tanpa ongkir/poin — dihitung saat checkout). */
export interface RekapKeranjang {
  subtotal: number;
  diskonKupon: number;
  /** subtotal − diskon kupon (ongkir & poin dihitung saat checkout). */
  nilaiBayar: number;
}

/** Rekap harga keranjang dari item + kupon terpasang (murni — ECOM-BR05). */
export function rekapKeranjang(
  items: ItemHitung[],
  kupon: {
    jenis: "PERSEN" | "NOMINAL" | "GRATIS_ONGKIR";
    persen: number | null;
    nilai: number | null;
    nilaiMaks: number | null;
  } | null,
): RekapKeranjang {
  const subtotal = subtotalDari(items);
  const diskonKupon =
    kupon == null || kupon.jenis === "GRATIS_ONGKIR"
      ? 0
      : diskonKuponEcom(kupon.jenis, kupon.persen ?? 0, kupon.nilai ?? 0, kupon.nilaiMaks, subtotal);
  return { subtotal, diskonKupon, nilaiBayar: Math.max(0, subtotal - diskonKupon) };
}

/** Rekap total checkout (F05 — BR05/BR07/BR12/BR14; murni). */
export interface RekapCheckout {
  subtotal: number;
  diskonKupon: number;
  ongkir: number;
  biayaLayanan: number;
  poinDitukar: number;
  nilaiPoin: number;
  nilaiTotal: number;
}

/**
 * Total checkout server-side: item − diskon kupon + biaya layanan + ongkir −
 * nilai poin ( nilai poin ditukar = 1 poin = Rp 1 — kebijakan redeem sederhana,
 * dibekukan pesanan; validasi cap/saldo di service).
 */
export function rekapCheckout(input: {
  items: ItemHitung[];
  kupon: { jenis: "PERSEN" | "NOMINAL" | "GRATIS_ONGKIR"; persen: number | null; nilai: number | null; nilaiMaks: number | null } | null;
  ongkir: number;
  biayaLayanan: number;
  poinDitukar: number;
}): RekapCheckout {
  const subtotal = subtotalDari(input.items);
  const diskonKupon =
    input.kupon == null || input.kupon.jenis === "GRATIS_ONGKIR"
      ? 0
      : diskonKuponEcom(input.kupon.jenis, input.kupon.persen ?? 0, input.kupon.nilai ?? 0, input.kupon.nilaiMaks, subtotal);
  const nilaiPoin = input.poinDitukar; // 1 poin = Rp 1
  const nilaiTotal = Math.max(
    0,
    rupiah(subtotal - diskonKupon + input.biayaLayanan + input.ongkir) - nilaiPoin,
  );
  return {
    subtotal,
    diskonKupon,
    ongkir: rupiah(input.ongkir),
    biayaLayanan: rupiah(input.biayaLayanan),
    poinDitukar: input.poinDitukar,
    nilaiPoin,
    nilaiTotal,
  };
}

/** Minimum belanja CFG-ECOM-07 — 0 = nonaktif (ECOM-BR07). */
export function layakMinimumBelanja(nilaiSebelumOngkir: number, minimum: number): boolean {
  return minimum <= 0 || nilaiSebelumOngkir >= minimum;
}

/**
 * Validasi redeem poin server-side (ECOM-BR14/CFG-ECOM-14): poin ≤ saldo dan
 * poin ≤ cap = floor(cap% × nilai dasar). Kembalikan `null` bila sah, pesan
 * field-issue bila tidak.
 */
export function cekRedeemPoin(
  poinDitukar: number,
  saldoPoin: number,
  capPersen: number,
  nilaiDasar: number,
): string | null {
  if (poinDitukar <= 0) return null;
  if (poinDitukar > saldoPoin) return "Saldo poin tidak mencukupi.";
  const cap = poinRedeemCapEcom(nilaiDasar, capPersen);
  if (poinDitukar > cap) return `Penukaran melewati batas ${capPersen}% nilai pesanan (maks ${cap} poin).`;
  return null;
}

/** Poin earn murni — delegasi helper paket (CFG-ECOM-14 earn_per_nominal). */
export function hitungPoinEarn(nilaiTotal: number, earnPerNominal: number): number {
  return poinEarnEcom(nilaiTotal, earnPerNominal);
}

/** Biaya layanan CFG-ECOM-12: NONAKTIF/IKUT_VENDOR(0 di ECOM — fee dibekukan PGW di tagihan gross)/FLAT(nominal). */
export function biayaLayanan(mode: string, flatNominal: number): number {
  if (mode === "FLAT") return rupiah(flatNominal);
  return 0;
}

/**
 * Uang sama dalam toleransi kontrak (M52/M15) — nilai default epsilon uang
 * `EPSILON_UANG` pgw (0.01) — murni lokal agar tidak impor lintas modul.
 */
export function uangSama(a: number, b: number): boolean {
  return Math.abs(a - b) <= 0.01;
}

/** Berat total gram fallback — 1000 g bila master INV NULL (D-09). */
export function beratItem(beratGram: number | null, qty: number): number {
  return (beratGram ?? 1000) * qty;
}

/**
 * Total berat gram kumpulan baris keranjang (D-09) — SATU sumber aturan
 * penjumlahan berat (Σ beratItem) untuk ongkir pratinjau & checkout final.
 */
export function totalBeratGramItems(
  items: ReadonlyArray<{ beratGram: number | null; qty: number }>,
): number {
  return items.reduce((a, it) => a + beratItem(it.beratGram, it.qty), 0);
}

/** Indikator stok CFG-ECOM-04 — tampilan ketersediaan (F02). */
export type ModeIndikatorStok = "QTY_EXACT" | "INDIKATOR" | "SEMBUNYIKAN";

/** Render tampilan ketersediaan dari cache qty + batas tampil (murni). */
export function tampilStok(
  mode: ModeIndikatorStok,
  qtyCache: number | null,
  batasTampil: number | null,
): { qtyTersediaCache: number | null } {
  if (mode === "SEMBUNYIKAN") return { qtyTersediaCache: null };
  if (mode === "INDIKATOR") {
    if (qtyCache == null) return { qtyTersediaCache: null };
    return { qtyTersediaCache: Math.min(qtyCache, batasTampil ?? 5) };
  }
  return { qtyTersediaCache: qtyCache };
}
