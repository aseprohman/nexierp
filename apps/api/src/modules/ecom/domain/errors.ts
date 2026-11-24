/**
 * Helper error berkode modul ECOM — DomainError (kernel `@/core/common`)
 * dengan kode katalog `KODE_ERROR_ECOM` (ECOM-001..028 — STD-10) + deskripsi
 * `DESKRIPSI_KODE_ERROR_ECOM` (paket @nexierp/schemas/ecom). Murni — tanpa
 * Nest/Drizzle (pola `shipment/domain/errors.ts`).
 */
import { DomainError } from "@/core/common";
import {
  DESKRIPSI_KODE_ERROR_ECOM,
  KODE_ERROR_ECOM,
  type KodeErrorEcom,
} from "@nexierp/schemas";

/** Susun pesan berkode — deskripsi katalog + rincian kontekstual. */
function pesan(detail: string, kode: KodeErrorEcom): string {
  const dasar = DESKRIPSI_KODE_ERROR_ECOM[kode] ?? "Kesalahan tidak dikenal.";
  return `${dasar}${detail ? ` — ${detail}` : ""} (${kode})`;
}

/** 400 — parameter/query tidak sah (ECOM-002). */
export function errParam(detail: string): DomainError {
  return DomainError.validation([{ field: "param", message: pesan(detail, KODE_ERROR_ECOM.PARAM_TIDAK_SAH) }]);
}

/** 404 — data tidak ditemukan / sudah dihapus (ECOM-003). */
export function errTidakAdaData(detail: string): DomainError {
  return DomainError.notFound(pesan(detail, KODE_ERROR_ECOM.TIDAK_DITEMUKAN), KODE_ERROR_ECOM.TIDAK_DITEMUKAN);
}

/** 409 — bentrok kunci unik (ECOM-001). */
export function errUnik(detail: string): DomainError {
  return DomainError.conflict(pesan(detail, KODE_ERROR_ECOM.UNIK_BENTROK), KODE_ERROR_ECOM.UNIK_BENTROK);
}

/** 409 — optimistic lock version bentrok (ECOM-022). */
export function errVersiBentrok(server: number, kirim: number): DomainError {
  return DomainError.conflict(
    pesan(`versi server ${server}, kirim ${kirim}.`, KODE_ERROR_ECOM.VERSI_BENTROK),
    KODE_ERROR_ECOM.VERSI_BENTROK,
  );
}

/** 403 — data bukan milik pemanggil (ECOM-023/BR03). */
export function errBukanMilik(): DomainError {
  return DomainError.forbidden(pesan("", KODE_ERROR_ECOM.DATA_SCOPE_DILANGGAR), KODE_ERROR_ECOM.DATA_SCOPE_DILANGGAR);
}

/** 422 — transisi status tidak sah (ECOM-012). */
export function errTransisi(status: string, target: string): DomainError {
  return DomainError.unprocessable(
    pesan(`${status} → ${target} ditolak.`, KODE_ERROR_ECOM.STATUS_TRANSISI_TAK_SAH),
    KODE_ERROR_ECOM.STATUS_TRANSISI_TAK_SAH,
  );
}

/** 422 — aturan bisnis umum berkode (pemetaan kode eksplisit pemanggil). */
export function errBisnis(detail: string, kode: KodeErrorEcom, _field = "bisnis"): DomainError {
  void _field;
  return DomainError.unprocessable(pesan(detail, kode), kode);
}

/** 422 — stok/ketersediaan tidak cukup (ECOM-004). */
export function errStok(detail: string): DomainError {
  return errBisnis(detail, KODE_ERROR_ECOM.STOK_TIDAK_CUKUP, "qty");
}

/** 422 — katalog bukan PUBLIK (ECOM-005). */
export function errKatalogBukanPublik(detail: string): DomainError {
  return errBisnis(detail, KODE_ERROR_ECOM.KATALOG_BUKAN_PUBLIK, "slug");
}

/** 422 — keranjang tidak AKTIF (ECOM-006). */
export function errKeranjangTidakAktif(detail = ""): DomainError {
  return errBisnis(detail, KODE_ERROR_ECOM.KERANJANG_TIDAK_AKTIF, "keranjang");
}

/** 422 — kupon tidak sah (ECOM-007). */
export function errKupon(detail: string): DomainError {
  return errBisnis(detail, KODE_ERROR_ECOM.KUPON_TAK_SAH, "kode");
}

/** 422 — nominal pembayaran beda (ECOM-010). */
export function errNominalBeda(detail: string): DomainError {
  return errBisnis(detail, KODE_ERROR_ECOM.NOMINAL_BAYAR_BEDA, "jumlah");
}

/** 422 — bukti transfer wajib (ECOM-011/BR17). */
export function errBuktiWajib(): DomainError {
  return errBisnis("", KODE_ERROR_ECOM.BUKTI_WAJIB, "buktiFileId");
}

/** 422 — ongkir tidak dari kalkulasi SHP sah (ECOM-014/BR12). */
export function errOngkir(detail: string): DomainError {
  return errBisnis(detail, KODE_ERROR_ECOM.ONGKIR_TAK_SAH, "kalkulasiRef");
}

/** 422 — ulasan tidak sah (ECOM-016). */
export function errReview(detail: string): DomainError {
  return errBisnis(detail, KODE_ERROR_ECOM.REVIEW_TAK_SAH, "review");
}

/** 403/404 — member tidak ditemukan (ECOM-017). */
export function errMemberTidakAda(detail = ""): DomainError {
  return DomainError.notFound(pesan(detail, KODE_ERROR_ECOM.MEMBER_TAK_DITEMUKAN), KODE_ERROR_ECOM.MEMBER_TAK_DITEMUKAN);
}

/** 403 — member diblokir (ECOM-018). */
export function errMemberDiblokir(): DomainError {
  return DomainError.forbidden(pesan("", KODE_ERROR_ECOM.MEMBER_DIBLOKIR), KODE_ERROR_ECOM.MEMBER_DIBLOKIR);
}

/** 422 — alamat tidak sah (ECOM-019). */
export function errAlamat(detail: string): DomainError {
  return errBisnis(detail, KODE_ERROR_ECOM.ALAMAT_TAK_SAH, "alamat");
}

/** 422 — poin tidak cukup (ECOM-020). */
export function errPoinKurang(detail: string): DomainError {
  return errBisnis(detail, KODE_ERROR_ECOM.POIN_TAK_CUKUP, "poinDitukar");
}

/** 422 — redeem melewati cap persen (ECOM-021/CFG-ECOM-14). */
export function errRedeemCap(detail: string): DomainError {
  return errBisnis(detail, KODE_ERROR_ECOM.REDEEM_CAP, "poinDitukar");
}

/** 422 — wajib alasan (ECOM-027/BR04). */
export function errWajibAlasan(detail: string): DomainError {
  return errBisnis(detail, KODE_ERROR_ECOM.WAJIB_ALASAN, "alasan");
}

/** 422 — kuota flash habis (ECOM-028/BR15). */
export function errFlashKuota(detail: string): DomainError {
  return errBisnis(detail, KODE_ERROR_ECOM.FLASH_KUOTA_HABIS, "kuota");
}

/** 502 — booking kurir gagal (ECOM-024). */
export function errKurirGagal(detail: string): DomainError {
  return DomainError.of(KODE_ERROR_ECOM.PENGIRIMAN_GAGAL, 502, pesan(detail, KODE_ERROR_ECOM.PENGIRIMAN_GAGAL));
}

/** 502 — bentuk intent PGW gagal (ECOM-025/M50). */
export function errPgwGagal(detail: string): DomainError {
  return DomainError.of(KODE_ERROR_ECOM.PGW_GAGAL, 502, pesan(detail, KODE_ERROR_ECOM.PGW_GAGAL));
}

/** 422 — ongkir fallback aktif (ECOM-015 — informatif, bukan 500). */
export function errOngkirFallback(detail: string): DomainError {
  return errBisnis(detail, KODE_ERROR_ECOM.ONKIR_FALLBACK, "ongkir");
}

/** 410 — jendela pembayaran berakhir (ECOM-026). */
export function errKedaluwarsa(detail: string): DomainError {
  return DomainError.unprocessable(pesan(detail, KODE_ERROR_ECOM.KEDALUWARSA), KODE_ERROR_ECOM.KEDALUWARSA);
}

/** 422 — pengajuan refund tidak sah (ECOM-013). */
export function errRefund(detail: string): DomainError {
  return errBisnis(detail, KODE_ERROR_ECOM.REFUND_TAK_SAH, "refund");
}

/** 422 — hold keranjang berakhir (ECOM-008). */
export function errHoldBerakhir(): DomainError {
  return errBisnis("", KODE_ERROR_ECOM.HOLD_BERAKHIR, "hold");
}

/** 422 — pesanan belum terbayar utk konversi (ECOM-009/BR08). */
export function errSoBelumTerbayar(): DomainError {
  return errBisnis("", KODE_ERROR_ECOM.SO_BELUM_TERBAYAR, "status");
}

/**
 * Pembungkus 23505 (unique violation — race slug/kode/nomor hidup) → error
 * berkode ECOM-001; `null` bila bukan — pemanggil WAJIB re-throw (pola
 * `kodeShp` shipment).
 */
export function errBentrokPg(err: unknown, detail?: string): DomainError | null {
  const code =
    (err as { code?: string })?.code ?? (err as { cause?: { code?: string } })?.cause?.code ?? "";
  if (code !== "23505") return null;
  return errUnik(detail ?? "kemungkinan permintaan duplikat.");
}
