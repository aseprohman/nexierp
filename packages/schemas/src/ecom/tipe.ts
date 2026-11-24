/**
 * Tipe & kosakata domain modul ECOM (E-COMMERCE — Portal Toko Online).
 *
 * Sumber: live DB (mirror `core/database/schema/ecom.ts` — cermin ddl/36 +
 * 50 + 65 + 67) + docs/analisa-modul-ecom-v3.md (BR ECOM-BR01..18, CFG-ECOM-
 * 01..15, katalog error ECOM-001..028, kontrak IN-01..11: PGW M50/M52,
 * SHP M55/M56/M58, SLS M14/M24, ACC M15).
 *
 * Guard satu sumber (G11/G12): semua kosakata berakhiran `_ECOM` / `Ecom`
 * dan schema/view berprefix `ecom` agar aman di barrel root; helper murni
 * SATU versi dipakai FE (portal member + backoffice web) & BE.
 */

// ---------------------------------------------------------------------------
// ENUM — cermin 1:1 live DB (urutan & ejaan persis)
// ---------------------------------------------------------------------------

export const STATUS_KATALOG_ECOM = ["DRAFT", "PUBLIK", "TERSEMBUNYI", "DIHENTIKAN"] as const;
export type StatusKatalogEcom = (typeof STATUS_KATALOG_ECOM)[number];
export const LABEL_STATUS_KATALOG_ECOM: Record<StatusKatalogEcom, string> = {
  DRAFT: "Draft",
  PUBLIK: "Publik",
  TERSEMBUNYI: "Tersembunyi",
  DIHENTIKAN: "Dihentikan",
};

export const STATUS_KATEGORI_ECOM = ["AKTIF", "NONAKTIF"] as const;
export type StatusKategoriEcom = (typeof STATUS_KATEGORI_ECOM)[number];
export const LABEL_STATUS_KATEGORI_ECOM: Record<StatusKategoriEcom, string> = {
  AKTIF: "Aktif",
  NONAKTIF: "Nonaktif",
};

export const SUMBER_HARGA_ECOM = ["MANUAL", "PRICELIST"] as const;
export type SumberHargaEcom = (typeof SUMBER_HARGA_ECOM)[number];
export const LABEL_SUMBER_HARGA_ECOM: Record<SumberHargaEcom, string> = {
  MANUAL: "Manual",
  PRICELIST: "Pricelist",
};

export const BADGE_KATALOG_ECOM = ["TERLARIS", "OFFICIAL", "BARU"] as const;
export type BadgeKatalogEcom = (typeof BADGE_KATALOG_ECOM)[number];
export const LABEL_BADGE_KATALOG_ECOM: Record<BadgeKatalogEcom, string> = {
  TERLARIS: "Terlaris",
  OFFICIAL: "Official",
  BARU: "Baru",
};

export const JENIS_MEDIA_ECOM = ["GAMBAR", "VIDEO"] as const;
export type JenisMediaEcom = (typeof JENIS_MEDIA_ECOM)[number];
export const LABEL_JENIS_MEDIA_ECOM: Record<JenisMediaEcom, string> = {
  GAMBAR: "Gambar",
  VIDEO: "Video",
};

export const STATUS_KERANJANG_ECOM = ["AKTIF", "DIPESAN", "DIBATALKAN", "KADALUARSA"] as const;
export type StatusKeranjangEcom = (typeof STATUS_KERANJANG_ECOM)[number];
export const LABEL_STATUS_KERANJANG_ECOM: Record<StatusKeranjangEcom, string> = {
  AKTIF: "Aktif",
  DIPESAN: "Dipesan",
  DIBATALKAN: "Dibatalkan",
  KADALUARSA: "Kadaluarsa",
};

export const STATUS_KUPON_ECOM = ["DRAFT", "AKTIF", "NONAKTIF", "HABIS_KUOTA", "KADALUARSA"] as const;
export type StatusKuponEcom = (typeof STATUS_KUPON_ECOM)[number];
export const LABEL_STATUS_KUPON_ECOM: Record<StatusKuponEcom, string> = {
  DRAFT: "Draft",
  AKTIF: "Aktif",
  NONAKTIF: "Nonaktif",
  HABIS_KUOTA: "Habis Kuota",
  KADALUARSA: "Kadaluarsa",
};

export const JENIS_KUPON_ECOM = ["PERSEN", "NOMINAL", "GRATIS_ONGKIR"] as const;
export type JenisKuponEcom = (typeof JENIS_KUPON_ECOM)[number];
export const LABEL_JENIS_KUPON_ECOM: Record<JenisKuponEcom, string> = {
  PERSEN: "Persen",
  NOMINAL: "Nominal",
  GRATIS_ONGKIR: "Gratis Ongkir",
};

export const STATUS_PESANAN_WEB_ECOM = [
  "MENUNGGU_PEMBAYARAN",
  "DIBAYAR",
  "DIPROSES",
  "DIKIRIM",
  "SELESAI",
  "DIBATALKAN",
  "REFUND",
] as const;
export type StatusPesananWebEcom = (typeof STATUS_PESANAN_WEB_ECOM)[number];
export const LABEL_STATUS_PESANAN_WEB_ECOM: Record<StatusPesananWebEcom, string> = {
  MENUNGGU_PEMBAYARAN: "Menunggu Pembayaran",
  DIBAYAR: "Dibayar",
  DIPROSES: "Diproses",
  DIKIRIM: "Dikirim",
  SELESAI: "Selesai",
  DIBATALKAN: "Dibatalkan",
  REFUND: "Refund",
};

export const STATUS_BAYAR_ECOM = ["BELUM_BAYAR", "TERBAYAR", "REFUNDED"] as const;
export type StatusBayarEcom = (typeof STATUS_BAYAR_ECOM)[number];
export const LABEL_STATUS_BAYAR_ECOM: Record<StatusBayarEcom, string> = {
  BELUM_BAYAR: "Belum Bayar",
  TERBAYAR: "Terbayar",
  REFUNDED: "Refunded",
};

export const STATUS_KONVERSI_ECOM = ["MENUNGGU", "ANTREAN_REVIEW", "TERBENTUK"] as const;
export type StatusKonversiEcom = (typeof STATUS_KONVERSI_ECOM)[number];
export const LABEL_STATUS_KONVERSI_ECOM: Record<StatusKonversiEcom, string> = {
  MENUNGGU: "Menunggu",
  ANTREAN_REVIEW: "Antrean Review",
  TERBENTUK: "Terbentuk",
};

export const KEJADIAN_PESANAN_ECOM = [
  "DIBUAT",
  "DIBAYAR",
  "DIPROSES",
  "DIKEMAS",
  "DIKIRIM",
  "SELESAI",
  "DIBATALKAN",
  "KEDALUWARSA",
  "REFUND_DIAJUKAN",
  "REFUND_DISETUJUI",
  "REFUND_DITOLAK",
  "REFUND_DIBAYAR",
] as const;
export type KejadianPesananEcom = (typeof KEJADIAN_PESANAN_ECOM)[number];
export const LABEL_KEJADIAN_PESANAN_ECOM: Record<KejadianPesananEcom, string> = {
  DIBUAT: "Dibuat",
  DIBAYAR: "Dibayar",
  DIPROSES: "Diproses",
  DIKEMAS: "Dikemas",
  DIKIRIM: "Dikirim",
  SELESAI: "Selesai",
  DIBATALKAN: "Dibatalkan",
  KEDALUWARSA: "Kedaluwarsa",
  REFUND_DIAJUKAN: "Refund Diajukan",
  REFUND_DISETUJUI: "Refund Disetujui",
  REFUND_DITOLAK: "Refund Ditolak",
  REFUND_DIBAYAR: "Refund Dibayar",
};

export const STATUS_FLASH_ECOM = ["DRAFT", "TERJADWAL", "BERJALAN", "SELESAI", "DIBATALKAN"] as const;
export type StatusFlashEcom = (typeof STATUS_FLASH_ECOM)[number];
export const LABEL_STATUS_FLASH_ECOM: Record<StatusFlashEcom, string> = {
  DRAFT: "Draft",
  TERJADWAL: "Terjadwal",
  BERJALAN: "Berjalan",
  SELESAI: "Selesai",
  DIBATALKAN: "Dibatalkan",
};

export const STATUS_REFUND_ECOM = ["DIAJUKAN", "DISETUJUI", "DITOLAK", "DIBAYAR"] as const;
export type StatusRefundEcom = (typeof STATUS_REFUND_ECOM)[number];
export const LABEL_STATUS_REFUND_ECOM: Record<StatusRefundEcom, string> = {
  DIAJUKAN: "Diajukan",
  DISETUJUI: "Disetujui",
  DITOLAK: "Ditolak",
  DIBAYAR: "Dibayar",
};

export const STATUS_REVIEW_ECOM = ["MENUNGGU_MODERASI", "TAYANG", "TERSEMBUNYI"] as const;
export type StatusReviewEcom = (typeof STATUS_REVIEW_ECOM)[number];
export const LABEL_STATUS_REVIEW_ECOM: Record<StatusReviewEcom, string> = {
  MENUNGGU_MODERASI: "Menunggu Moderasi",
  TAYANG: "Tayang",
  TERSEMBUNYI: "Tersembunyi",
};

export const STATUS_MEMBER_ECOM = ["AKTIF", "DIBLOKIR"] as const;
export type StatusMemberEcom = (typeof STATUS_MEMBER_ECOM)[number];
export const LABEL_STATUS_MEMBER_ECOM: Record<StatusMemberEcom, string> = {
  AKTIF: "Aktif",
  DIBLOKIR: "Diblokir",
};

export const TIPE_POIN_ECOM = ["EARN", "REDEEM", "HANGUS", "KOREKSI"] as const;
export type TipePoinEcom = (typeof TIPE_POIN_ECOM)[number];
export const LABEL_TIPE_POIN_ECOM: Record<TipePoinEcom, string> = {
  EARN: "Earn",
  REDEEM: "Redeem",
  HANGUS: "Hangus",
  KOREKSI: "Koreksi",
};

export const JENIS_TOKEN_MEMBER_ECOM = ["RESET_SANDI"] as const;
export type JenisTokenMemberEcom = (typeof JENIS_TOKEN_MEMBER_ECOM)[number];

export const POSISI_BANNER_ECOM = ["HERO", "STRIP", "KATEGORI"] as const;
export type PosisiBannerEcom = (typeof POSISI_BANNER_ECOM)[number];
export const LABEL_POSISI_BANNER_ECOM: Record<PosisiBannerEcom, string> = {
  HERO: "Hero",
  STRIP: "Strip",
  KATEGORI: "Kategori",
};

export const STATUS_BANNER_ECOM = ["AKTIF", "NONAKTIF"] as const;
export type StatusBannerEcom = (typeof STATUS_BANNER_ECOM)[number];
export const LABEL_STATUS_BANNER_ECOM: Record<StatusBannerEcom, string> = {
  AKTIF: "Aktif",
  NONAKTIF: "Nonaktif",
};

/** Sumber order kurir SHP yang sah utk pesanan web (IN-10/M58). */
export const SUMBER_ORDER_ECOM = "ECOM_OUTBOUND" as const;

/** Metode bayar pesanan web — gateway (M50) atau transfer manual (M15). */
export const METODE_BAYAR_ECOM = ["GATEWAY", "TRANSFER_MANUAL"] as const;
export type MetodeBayarEcom = (typeof METODE_BAYAR_ECOM)[number];
export const LABEL_METODE_BAYAR_ECOM: Record<MetodeBayarEcom, string> = {
  GATEWAY: "Gateway",
  TRANSFER_MANUAL: "Transfer Manual",
};

// ---------------------------------------------------------------------------
// CFG-ECOM — parameter modul (core_module_configs, podman/seed-ecom-core.sql)
// ---------------------------------------------------------------------------

export const PARAM_ECOM_CFG = {
  TAMU: "CFG-ECOM-01",
  TRANSFER_MANUAL: "CFG-ECOM-02",
  BACKORDER: "CFG-ECOM-03",
  INDIKATOR: "CFG-ECOM-04",
  LIVE_SHP: "CFG-ECOM-05",
  ONGKIR_MANUAL: "CFG-ECOM-06",
  NOMINAL_MANUAL: "CFG-ECOM-07",
  POIN_AKTIF: "CFG-ECOM-08",
  AMBANG_REFUND: "CFG-ECOM-09",
  HOLD_KERANJANG_MENIT: "CFG-ECOM-10",
  POIN_MOMEN: "CFG-ECOM-11",
  BIAYA_LAYANAN: "CFG-ECOM-12",
  KEDALUWARSA_BAYAR_JAM: "CFG-ECOM-13",
  POIN_KONFIG: "CFG-ECOM-14",
  FALLBACK_SHIP: "CFG-ECOM-15",
  TELEPON_PENGIRIM: "CFG-ECOM-16",
  SWEEP_SHIP: "CFG-ECOM-17",
} as const;
export type ParamEcomCfg = (typeof PARAM_ECOM_CFG)[keyof typeof PARAM_ECOM_CFG];

/** Bentuk CFG-ECOM-14 (json) — poin loyalitas. */
export interface PoinKonfigEcom {
  aktif: boolean;
  earn_per_nominal: number;
  redeem_cap_persen: number;
  masa_hangus_hari: number;
}

/** Snapshot opsi pengiriman dari kalkulasi SHP — dibekukan di pesanan. */
export interface OpsiKirimEcom {
  kodeKurir: string;
  namaKurir: string;
  kodeLayanan: string;
  namaLayanan: string;
  harga: number;
  etd?: string | null;
}

// ---------------------------------------------------------------------------
// KODE ERROR — katalog ECOM-001..028 (STD-10)
// ---------------------------------------------------------------------------

export const KODE_ERROR_ECOM = {
  UNIK_BENTROK: "ECOM-001",
  PARAM_TIDAK_SAH: "ECOM-002",
  TIDAK_DITEMUKAN: "ECOM-003",
  STOK_TIDAK_CUKUP: "ECOM-004",
  KATALOG_BUKAN_PUBLIK: "ECOM-005",
  KERANJANG_TIDAK_AKTIF: "ECOM-006",
  KUPON_TAK_SAH: "ECOM-007",
  HOLD_BERAKHIR: "ECOM-008",
  SO_BELUM_TERBAYAR: "ECOM-009",
  NOMINAL_BAYAR_BEDA: "ECOM-010",
  BUKTI_WAJIB: "ECOM-011",
  STATUS_TRANSISI_TAK_SAH: "ECOM-012",
  REFUND_TAK_SAH: "ECOM-013",
  ONGKIR_TAK_SAH: "ECOM-014",
  ONKIR_FALLBACK: "ECOM-015",
  REVIEW_TAK_SAH: "ECOM-016",
  MEMBER_TAK_DITEMUKAN: "ECOM-017",
  MEMBER_DIBLOKIR: "ECOM-018",
  ALAMAT_TAK_SAH: "ECOM-019",
  POIN_TAK_CUKUP: "ECOM-020",
  REDEEM_CAP: "ECOM-021",
  VERSI_BENTROK: "ECOM-022",
  DATA_SCOPE_DILANGGAR: "ECOM-023",
  PENGIRIMAN_GAGAL: "ECOM-024",
  PGW_GAGAL: "ECOM-025",
  KEDALUWARSA: "ECOM-026",
  WAJIB_ALASAN: "ECOM-027",
  FLASH_KUOTA_HABIS: "ECOM-028",
} as const;
export type KodeErrorEcom = (typeof KODE_ERROR_ECOM)[keyof typeof KODE_ERROR_ECOM];

/** Deskripsi berbahasa untuk UI (peta kode → pesan Indonesia — pola tgs/wa). */
export const DESKRIPSI_KODE_ERROR_ECOM: Record<string, string> = {
  [KODE_ERROR_ECOM.UNIK_BENTROK]: "Data bentrok kunci unik — muat ulang lalu ulangi.",
  [KODE_ERROR_ECOM.PARAM_TIDAK_SAH]: "Parameter tidak sah.",
  [KODE_ERROR_ECOM.TIDAK_DITEMUKAN]: "Data tidak ditemukan atau sudah dihapus.",
  [KODE_ERROR_ECOM.STOK_TIDAK_CUKUP]: "Stok tidak mencukupi.",
  [KODE_ERROR_ECOM.KATALOG_BUKAN_PUBLIK]: "Produk belum dipublikasikan.",
  [KODE_ERROR_ECOM.KERANJANG_TIDAK_AKTIF]: "Keranjang tidak aktif — mulai keranjang baru.",
  [KODE_ERROR_ECOM.KUPON_TAK_SAH]: "Kupon tidak sah / syarat minimum belum terpenuhi.",
  [KODE_ERROR_ECOM.HOLD_BERAKHIR]: "Waktu hold stok berakhir — checkout ulang.",
  [KODE_ERROR_ECOM.SO_BELUM_TERBAYAR]: "Pesanan belum terbayar — konversi SO ditahan (ECOM-BR08).",
  [KODE_ERROR_ECOM.NOMINAL_BAYAR_BEDA]: "Nominal pembayaran tidak cocok dengan tagihan (M52).",
  [KODE_ERROR_ECOM.BUKTI_WAJIB]: "Bukti transfer wajib diunggah dulu (ECOM-BR17).",
  [KODE_ERROR_ECOM.STATUS_TRANSISI_TAK_SAH]: "Transisi status tidak sah.",
  [KODE_ERROR_ECOM.REFUND_TAK_SAH]: "Pengajuan refund tidak sah untuk status pesanan ini.",
  [KODE_ERROR_ECOM.ONGKIR_TAK_SAH]: "Ongkir hanya boleh dari kalkulasi SHP sah (ECOM-BR12).",
  [KODE_ERROR_ECOM.ONKIR_FALLBACK]: "Kalkulasi ongkir live gagal — fallback manual aktif.",
  [KODE_ERROR_ECOM.REVIEW_TAK_SAH]: "Ulasan hanya untuk pesanan selesai produk terkait.",
  [KODE_ERROR_ECOM.MEMBER_TAK_DITEMUKAN]: "Member tidak ditemukan.",
  [KODE_ERROR_ECOM.MEMBER_DIBLOKIR]: "Akun member diblokir.",
  [KODE_ERROR_ECOM.ALAMAT_TAK_SAH]: "Alamat pengiriman tidak lengkap.",
  [KODE_ERROR_ECOM.POIN_TAK_CUKUP]: "Saldo poin tidak mencukupi.",
  [KODE_ERROR_ECOM.REDEEM_CAP]: "Penukaran poin melewati batas cap persen (CFG-ECOM-14).",
  [KODE_ERROR_ECOM.VERSI_BENTROK]: "Data berubah di server — muat ulang lalu ulangi.",
  [KODE_ERROR_ECOM.DATA_SCOPE_DILANGGAR]: "Data bukan milik Anda (ECOM-BR03).",
  [KODE_ERROR_ECOM.PENGIRIMAN_GAGAL]: "Booking kurir gagal — coba kurir lain / fallback.",
  [KODE_ERROR_ECOM.PGW_GAGAL]: "Bentuk intent pembayaran gagal (M50).",
  [KODE_ERROR_ECOM.KEDALUWARSA]: "Jendela pembayaran berakhir (CFG-ECOM-13).",
  [KODE_ERROR_ECOM.WAJIB_ALASAN]: "Aksi ini wajib menyertakan alasan (ECOM-BR04).",
  [KODE_ERROR_ECOM.FLASH_KUOTA_HABIS]: "Kuota harga flash habis (ECOM-BR15).",
};

// ---------------------------------------------------------------------------
// HELPER MURNI — SATU versi FE & BE (G12)
// ---------------------------------------------------------------------------

/**
 * Kalkulasi diskon kupon murni (ECOM-BR05 recompute server-side; FE preview
 * memakai fungsi yang SAMA):
 *  - PERSEN : min(subtotal × persen/100, nilaiMaks ?? ∞)
 *  - NOMINAL: min(nilai, subtotal) — tidak boleh negatif
 *  - GRATIS_ONGKIR: 0 utk subtotal (ongkir diturunkan saat checkout)
 */
export function diskonKuponEcom(
  jenis: JenisKuponEcom,
  persen: number,
  nilai: number,
  nilaiMaks: number | null | undefined,
  subtotal: number,
): number {
  if (jenis === "PERSEN") {
    const mentah = (subtotal * persen) / 100;
    return Math.min(Math.round(mentah), nilaiMaks ?? mentah, subtotal);
  }
  if (jenis === "NOMINAL") return Math.min(nilai, subtotal);
  return 0; // GRATIS_ONGKIR
}

/** Poin earn murni — CFG-ECOM-14 (floor dari nominal / earn_per_nominal). */
export function poinEarnEcom(nilaiTotal: number, earnPerNominal: number): number {
  if (earnPerNominal <= 0) return 0;
  return Math.floor(nilaiTotal / earnPerNominal);
}

/** Cap redeem murni — poin maks yang boleh ditukar = cap% × nilai total. */
export function poinRedeemCapEcom(nilaiTotal: number, capPersen: number): number {
  return Math.floor((nilaiTotal * capPersen) / 100);
}

/** Slug katalog murni dari judul — kebab-case (dipakai FE preview & BE). */
export function slugEcom(judul: string): string {
  return judul
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 180);
}

/** Kepemilikan keranjang/pesanan murni — member ATAU sesi tamu (ECOM-BR03). */
export function milikSendiriEcom(
  row: { idEcomMember: number | null; idSlsPelanggan: number | null; sesiPerangkat: string | null; sesiRef?: string | null },
  identitas: { idEcomMember?: number | null; idSlsPelanggan?: number | null; sesiRef?: string | null },
): boolean {
  if (identitas.idEcomMember != null) return row.idEcomMember === identitas.idEcomMember;
  if (identitas.idSlsPelanggan != null) return row.idSlsPelanggan === identitas.idSlsPelanggan;
  const sesi = identitas.sesiRef ?? row.sesiPerangkat;
  return sesi != null && (row.sesiRef ?? row.sesiPerangkat) === sesi;
}
