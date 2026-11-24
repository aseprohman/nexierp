/**
 * View respons modul ECOM — kontrak kunci CERMIN respons controller (guard
 * G8). numeric PG → number saat baca; waktu ISO string; master/transaksi
 * ber-`version`; wishlist/timeline append-only tanpa version.
 */
import { z } from "zod";

import {
  BADGE_KATALOG_ECOM,
  JENIS_KUPON_ECOM,
  KEJADIAN_PESANAN_ECOM,
  LABEL_KEJADIAN_PESANAN_ECOM,
  METODE_BAYAR_ECOM,
  POSISI_BANNER_ECOM,
  STATUS_BAYAR_ECOM,
  STATUS_FLASH_ECOM,
  STATUS_KATEGORI_ECOM,
  STATUS_KATALOG_ECOM,
  STATUS_KERANJANG_ECOM,
  STATUS_KONVERSI_ECOM,
  STATUS_KUPON_ECOM,
  STATUS_MEMBER_ECOM,
  STATUS_PESANAN_WEB_ECOM,
  STATUS_REFUND_ECOM,
  STATUS_REVIEW_ECOM,
  TIPE_POIN_ECOM,
} from "./tipe";

const iso = z.string();
const nullableIso = z.string().nullable();
const id = z.number().int();
const entityId = z.string().uuid();
const money = z.number();

// ---------------------------------------------------------------------------
// STOREFRONT (publik)
// ---------------------------------------------------------------------------

export const ecomKategoriViewSchema = z.object({
  id,
  entityId,
  slug: z.string(),
  nama: z.string(),
  labelPendek: z.string().nullable(),
  deskripsi: z.string().nullable(),
  // Thumbnail kategori — referensi core_files (ddl/80); NULL = tanpa thumbnail.
  fileId: z.number().int().positive().nullable(),
  /** Thumbnail kategori — URL relatif admin `/system/files/{entityId}/url`; NULL = fallback inisial. */
  thumbnailUrl: z.string().nullable(),
  urutan: z.number().int(),
  status: z.enum(STATUS_KATEGORI_ECOM),
  jumlahProduk: z.number().int().default(0),
});
export type EcomKategoriView = z.infer<typeof ecomKategoriViewSchema>;

export const ecomProdukCardViewSchema = z.object({
  id,
  entityId,
  slug: z.string(),
  judul: z.string(),
  hargaWeb: money,
  badge: z.enum(BADGE_KATALOG_ECOM).nullable(),
  ratingRataCache: money.nullable(),
  ulasanCountCache: z.number().int().nullable(),
  terjualCache: z.number().int().nullable(),
  /** Cover media pertama (urutan terkecil) — URL relatif API media. */
  coverUrl: z.string().nullable(),
  /** Id numerik core_files cover (additive 2026-11-23 — konsumen lintas
   *  modul, mis. WA status story memilih produk + lampiran cover-nya). */
  idCoreFiles: z.number().int().nullable(),
  qtyTersediaCache: z.number().int().nullable(),
});
export type EcomProdukCardView = z.infer<typeof ecomProdukCardViewSchema>;

export const ecomProdukDetailViewSchema = ecomProdukCardViewSchema.extend({
  deskripsi: z.string().nullable(),
  highlights: z.array(z.string()),
  preOrder: z.boolean(),
  catatanPreOrder: z.string().nullable(),
  batasTampilStok: z.number().int(),
  kategoriSlug: z.string().nullable(),
  kategoriNama: z.string().nullable(),
  media: z.array(
    z.object({
      id,
      jenis: z.enum(["GAMBAR", "VIDEO"]),
      url: z.string().nullable(),
      alt: z.string().nullable(),
    }),
  ),
});
export type EcomProdukDetailView = z.infer<typeof ecomProdukDetailViewSchema>;

export const ecomReviewPublikViewSchema = z.object({
  id,
  penulisNama: z.string(),
  rating: z.number().int(),
  isi: z.string().nullable(),
  balasan: z.string().nullable(),
  createdAt: iso,
});
export type EcomReviewPublikView = z.infer<typeof ecomReviewPublikViewSchema>;

export const ecomBannerPublikViewSchema = z.object({
  id,
  judul: z.string(),
  posisi: z.enum(POSISI_BANNER_ECOM),
  tautan: z.string().nullable(),
  gambarUrl: z.string().nullable(),
  urutan: z.number().int(),
});
export type EcomBannerPublikView = z.infer<typeof ecomBannerPublikViewSchema>;

export const ecomFlashPublikViewSchema = z.object({
  id,
  nomor: z.string(),
  judul: z.string(),
  periodeMulai: iso,
  periodeBerakhir: iso,
  items: z.array(
    z.object({
      idEcomKatalogOnline: id,
      slug: z.string(),
      judul: z.string(),
      hargaFlash: money,
      hargaNormal: money.nullable(),
      kuota: z.number().int(),
      terpakai: z.number().int(),
      coverUrl: z.string().nullable(),
    }),
  ),
});
export type EcomFlashPublikView = z.infer<typeof ecomFlashPublikViewSchema>;

// ---------------------------------------------------------------------------
// KERANJANG
// ---------------------------------------------------------------------------

export const ecomKeranjangItemViewSchema = z.object({
  id,
  slug: z.string().nullable(),
  judul: z.string().nullable(),
  qty: z.number().int(),
  hargaSatuan: money,
  subtotal: money,
  varianLabel: z.string().nullable(),
  coverUrl: z.string().nullable(),
  stokTersedia: z.number().int().nullable(),
  /** Berat master INV per unit (inv_produk.berat_gram via SKU item/katalog). */
  beratGram: z.number().int().nullable(),
});
export type EcomKeranjangItemView = z.infer<typeof ecomKeranjangItemViewSchema>;

export const ecomKeranjangViewSchema = z.object({
  id,
  entityId,
  status: z.enum(STATUS_KERANJANG_ECOM),
  items: z.array(ecomKeranjangItemViewSchema),
  subtotal: money,
  diskonKupon: money,
  kuponKode: z.string().nullable(),
  holdBerakhirAt: nullableIso,
  nilaiBayar: money, // subtotal - diskon (ongkir & poin dihitung saat checkout)
});
export type EcomKeranjangView = z.infer<typeof ecomKeranjangViewSchema>;

// ---------------------------------------------------------------------------
// PENGIRIMAN (kalkulasi SHP live)
// ---------------------------------------------------------------------------

export const ecomOpsiKirimViewSchema = z.object({
  kalkulasiRef: z.string(),
  opsi: z.array(
    z.object({
      opsiRef: z.string(),
      kodeKurir: z.string(),
      namaKurir: z.string(),
      kodeLayanan: z.string(),
      namaLayanan: z.string(),
      harga: money,
      etd: z.string().nullable(),
    }),
  ),
});
export type EcomOpsiKirimView = z.infer<typeof ecomOpsiKirimViewSchema>;

// ---------------------------------------------------------------------------
// PESANAN WEB
// ---------------------------------------------------------------------------

export const ecomPesananItemViewSchema = z.object({
  id,
  judul: z.string(),
  qty: z.number().int(),
  hargaSatuan: money,
  subtotal: money,
  varianLabel: z.string().nullable(),
  slug: z.string().nullable(),
  /** Sudah ada ulasan hidup untuk produk ini pada pesanan — tombol Ulas
   *  disembunyikan (uq satu ulasan per pembelian per produk). */
  sudahDiulas: z.boolean(),
});
export type EcomPesananItemView = z.infer<typeof ecomPesananItemViewSchema>;

export const ecomPesananWebViewSchema = z.object({
  id,
  entityId,
  nomor: z.string(),
  status: z.enum(STATUS_PESANAN_WEB_ECOM),
  statusBayar: z.enum(STATUS_BAYAR_ECOM),
  metodeBayar: z.enum(METODE_BAYAR_ECOM),
  namaPembeli: z.string().nullable(),
  email: z.string().nullable(),
  telepon: z.string().nullable(),
  alamatKirim: z.string().nullable(),
  kodePosKirim: z.string().nullable(),
  // Nama wilayah kirim — resolusi snapshot id_core_kelurahan_kirim (checkout
  // alamat member); NULL bila pesanan tanpa kelurahan (alamat bebas).
  kelurahanKirim: z.string().nullable(),
  kecamatanKirim: z.string().nullable(),
  kotaKirim: z.string().nullable(),
  provinsiKirim: z.string().nullable(),
  nilaiSubtotal: money,
  diskonKupon: money,
  ongkir: money,
  biayaLayanan: money,
  poinDitukar: z.number().int(),
  nilaiTotal: money,
  gatewayRef: z.string().nullable(),
  /** URL bayar dari intent PGW (M50) — untuk halaman pembayaran. */
  urlBayar: z.string().nullable(),
  kedaluwarsaBayarAt: nullableIso,
  statusKonversi: z.enum(STATUS_KONVERSI_ECOM),
  soNomor: z.string().nullable(),
  resi: z.string().nullable(),
  trackingLink: z.string().nullable(),
  sumberResi: z.string().nullable(),
  waktuBayar: nullableIso,
  waktuDiterima: nullableIso,
  nilaiRefund: money.nullable(),
  alasanBatal: z.string().nullable(),
  opsiKirim: z.record(z.unknown()).nullable(),
  buktiUrl: z.string().nullable(),
  items: z.array(ecomPesananItemViewSchema).default([]),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type EcomPesananWebView = z.infer<typeof ecomPesananWebViewSchema>;

export const ecomUlasanPesananViewSchema = z.object({
  id,
  katalogId: id,
  slug: z.string().nullable(),
  judulProduk: z.string().nullable(),
  rating: z.number().int(),
  isi: z.string().nullable(),
  balasan: z.string().nullable(),
  status: z.enum(STATUS_REVIEW_ECOM),
  createdAt: iso,
});
export type EcomUlasanPesananView = z.infer<typeof ecomUlasanPesananViewSchema>;

export const ecomPesananRiwayatViewSchema = z.object({
  id,
  kejadian: z.enum(KEJADIAN_PESANAN_ECOM),
  label: z.enum(Object.values(LABEL_KEJADIAN_PESANAN_ECOM) as [string, ...string[]]),
  catatan: z.string().nullable(),
  aktor: z.string().nullable(),
  waktu: iso,
});
export type EcomPesananRiwayatView = z.infer<typeof ecomPesananRiwayatViewSchema>;

// ---------------------------------------------------------------------------
// MEMBER / POIN / WISHLIST / ALAMAT
// ---------------------------------------------------------------------------

export const ecomMemberMeViewSchema = z.object({
  id,
  entityId,
  email: z.string(),
  nama: z.string(),
  telepon: z.string().nullable(),
  saldoPoin: z.number().int(),
  status: z.enum(STATUS_MEMBER_ECOM),
  version: z.number().int(),
});
export type EcomMemberMeView = z.infer<typeof ecomMemberMeViewSchema>;

export const ecomLedgerPoinViewSchema = z.object({
  id,
  tipe: z.enum(TIPE_POIN_ECOM),
  jumlah: z.number().int(),
  saldoSetelah: z.number().int(),
  referensi: z.string().nullable(),
  catatan: z.string().nullable(),
  waktu: iso,
});
export type EcomLedgerPoinView = z.infer<typeof ecomLedgerPoinViewSchema>;

export const ecomAlamatViewSchema = z.object({
  id,
  entityId,
  penerima: z.string(),
  telepon: z.string().nullable(),
  label: z.string().nullable(),
  alamatLengkap: z.string(),
  kodePos: z.string().nullable(),
  idCoreProvinsi: id.nullable(),
  idCoreKota: id.nullable(),
  idCoreKecamatan: id.nullable(),
  idCoreKelurahan: id.nullable(),
  provinsiNama: z.string().nullable(),
  kotaNama: z.string().nullable(),
  kecamatanNama: z.string().nullable(),
  kelurahanNama: z.string().nullable(),
  tandaUtama: z.boolean(),
  version: z.number().int(),
});
export type EcomAlamatView = z.infer<typeof ecomAlamatViewSchema>;

export const ecomWishlistViewSchema = z.object({
  id,
  produk: ecomProdukCardViewSchema,
  createdAt: iso,
});
export type EcomWishlistView = z.infer<typeof ecomWishlistViewSchema>;

// ---------------------------------------------------------------------------
// BACKOFFICE views
// ---------------------------------------------------------------------------

/** Baris kategori ADMIN = view publik + `version` (mutasi optimistic PATCH/DELETE — pola banner admin). */
export const ecomKategoriAdminViewSchema = ecomKategoriViewSchema.extend({
  version: z.number().int(),
});
export type EcomKategoriAdminView = z.infer<typeof ecomKategoriAdminViewSchema>;

export const ecomKatalogAdminViewSchema = ecomProdukDetailViewSchema.extend({
  idInvProduk: id,
  produkKode: z.string().nullable(),
  produkNama: z.string().nullable(),
  status: z.enum(STATUS_KATALOG_ECOM),
  perluDitinjau: z.boolean(),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type EcomKatalogAdminView = z.infer<typeof ecomKatalogAdminViewSchema>;

export const ecomKuponAdminViewSchema = z.object({
  id,
  entityId,
  kode: z.string(),
  nama: z.string(),
  jenis: z.enum(JENIS_KUPON_ECOM),
  persen: money.nullable(),
  nilai: money.nullable(),
  nilaiMaks: money.nullable(),
  syaratMinimum: money,
  periodeMulai: iso,
  periodeBerakhir: iso,
  kuotaTotal: z.number().int().nullable(),
  kuotaPerPelanggan: z.number().int(),
  kuotaTerpakai: z.number().int(),
  status: z.enum(STATUS_KUPON_ECOM),
  terikatProduk: z.string().nullable(),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type EcomKuponAdminView = z.infer<typeof ecomKuponAdminViewSchema>;

export const ecomFlashAdminViewSchema = z.object({
  id,
  entityId,
  nomor: z.string(),
  judul: z.string(),
  periodeMulai: iso,
  periodeBerakhir: iso,
  status: z.enum(STATUS_FLASH_ECOM),
  items: z.array(
    z.object({
      id,
      idEcomKatalogOnline: id,
      slug: z.string().nullable(),
      judul: z.string().nullable(),
      hargaFlash: money,
      kuota: z.number().int(),
      terpakai: z.number().int(),
    }),
  ),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type EcomFlashAdminView = z.infer<typeof ecomFlashAdminViewSchema>;

export const ecomBannerAdminViewSchema = z.object({
  id,
  entityId,
  judul: z.string(),
  posisi: z.enum(POSISI_BANNER_ECOM),
  tautan: z.string().nullable(),
  gambarUrl: z.string().nullable(),
  urutan: z.number().int(),
  periodeMulai: nullableIso,
  periodeBerakhir: nullableIso,
  status: z.enum(["AKTIF", "NONAKTIF"]),
  alasanNonaktif: z.string().nullable(),
  version: z.number().int(),
  createdAt: iso,
});
export type EcomBannerAdminView = z.infer<typeof ecomBannerAdminViewSchema>;

export const ecomReviewAdminViewSchema = z.object({
  id,
  entityId,
  produkJudul: z.string().nullable(),
  produkSlug: z.string().nullable(),
  nomorPesanan: z.string().nullable(),
  penulisNama: z.string(),
  rating: z.number().int(),
  isi: z.string(),
  balasan: z.string().nullable(),
  status: z.enum(STATUS_REVIEW_ECOM),
  alasanModerasi: z.string().nullable(),
  version: z.number().int(),
  createdAt: iso,
});
export type EcomReviewAdminView = z.infer<typeof ecomReviewAdminViewSchema>;

export const ecomRefundAdminViewSchema = z.object({
  id,
  entityId,
  nomor: z.string(),
  nomorPesanan: z.string().nullable(),
  memberEmail: z.string().nullable(),
  alasan: z.string(),
  itemAlasan: z.string().nullable(),
  nilai: money,
  status: z.enum(STATUS_REFUND_ECOM),
  alasanKeputusan: z.string().nullable(),
  waktuKeputusan: nullableIso,
  referensiBayar: z.string().nullable(),
  waktuDibayar: nullableIso,
  version: z.number().int(),
  createdAt: iso,
});
export type EcomRefundAdminView = z.infer<typeof ecomRefundAdminViewSchema>;

export const ecomMemberAdminViewSchema = z.object({
  id,
  entityId,
  email: z.string(),
  nama: z.string(),
  telepon: z.string().nullable(),
  saldoPoin: z.number().int(),
  status: z.enum(STATUS_MEMBER_ECOM),
  totalPesanan: z.number().int(),
  nilaiBelanja: money,
  version: z.number().int(),
  createdAt: iso,
});
export type EcomMemberAdminView = z.infer<typeof ecomMemberAdminViewSchema>;

/** Riwayat pesanan ringkas utk detail member admin (F09) — pick dari view
 * pesanan (bukti transaksi: semua status, bukan hanya terbayar). */
export const ecomRiwayatPesananMemberSchema = ecomPesananWebViewSchema.pick({
  id: true,
  nomor: true,
  status: true,
  statusBayar: true,
  nilaiTotal: true,
  createdAt: true,
});
export type EcomRiwayatPesananMember = z.infer<typeof ecomRiwayatPesananMemberSchema>;

/** Detail member admin (F09) — profil + bukti transaksi (riwayat pesanan
 * terakhir + ledger poin) supaya angka saldo/belanja bisa direkonsiliasi. */
export const ecomMemberDetailSchema = z.object({
  member: ecomMemberAdminViewSchema,
  pesanan: z.array(ecomRiwayatPesananMemberSchema),
  ledger: z.array(ecomLedgerPoinViewSchema),
});
export type EcomMemberDetail = z.infer<typeof ecomMemberDetailSchema>;

export const ecomDashboardViewSchema = z.object({
  pesananMenungguBayar: z.number().int(),
  pesananPerluDiproses: z.number().int(),
  pesananDikirim: z.number().int(),
  pesananSelesai: z.number().int(),
  nilaiOmzet: money,
  reviewModerasi: z.number().int(),
  refundAktif: z.number().int(),
  memberAktif: z.number().int(),
  produkPublik: z.number().int(),
  flashBerjalan: z.number().int(),
});
export type EcomDashboardView = z.infer<typeof ecomDashboardViewSchema>;

/** Satu titik bulan analitik dashboard (F14) — omzet = TERBAYAR non-batal. */
export const ecomDashboardTrenBulananSchema = z.object({
  /** Bucket bulan "YYYY-MM" (waktu server). */
  bulan: z.string(),
  pesanan: z.number().int(),
  dibatalkan: z.number().int(),
  selesai: z.number().int(),
  terbayar: z.number().int(),
  omzet: money,
});
export type EcomDashboardTrenBulanan = z.infer<typeof ecomDashboardTrenBulananSchema>;

/** Omzet per kategori storefront pada jendela analitik ("Tanpa Kategori" untuk NULL). */
export const ecomDashboardKategoriSchema = z.object({
  kategori: z.string(),
  omzet: money,
  qty: z.number().int(),
});
export type EcomDashboardKategori = z.infer<typeof ecomDashboardKategoriSchema>;

/** Produk terlaris (snapshot judul item pesanan) pada jendela analitik. */
export const ecomDashboardProdukSchema = z.object({
  judul: z.string(),
  kategori: z.string().nullable(),
  qty: z.number().int(),
  omzet: money,
});
export type EcomDashboardProduk = z.infer<typeof ecomDashboardProdukSchema>;

/** Komposisi status pesanan pada jendela analitik. */
export const ecomDashboardStatusSchema = z.object({
  status: z.enum(STATUS_PESANAN_WEB_ECOM),
  jumlah: z.number().int(),
});
export type EcomDashboardStatus = z.infer<typeof ecomDashboardStatusSchema>;

/** View analitik dashboard admin (F14) — jendela N bulan terakhir
 * (termasuk bulan berjalan); angka dapat dijelaskan dari query layer. */
export const ecomDashboardAnalitikViewSchema = z.object({
  /** Parameter jendela (jumlah bulan) yang dipakai server. */
  bulan: z.number().int().min(1).max(24),
  trenBulanan: z.array(ecomDashboardTrenBulananSchema),
  omzetPerKategori: z.array(ecomDashboardKategoriSchema),
  topProduk: z.array(ecomDashboardProdukSchema),
  komposisiStatus: z.array(ecomDashboardStatusSchema),
  ringkasan: z.object({
    /** Bulan berjalan vs bulan sebelumnya — dasar RESUME & delta kartu. */
    omzetPeriode: money,
    omzetPeriodeLalu: money,
    deltaOmzetPersen: z.number().nullable(),
    pesananPeriode: z.number().int(),
    pesananPeriodeLalu: z.number().int(),
    deltaPesananPersen: z.number().nullable(),
    /** Rata-rata pesanan per bulan pada jendela. */
    rataPesananBulanan: z.number(),
    /** Nilai pesanan rata-rata (AOV) bulan berjalan — null bila tak terbayar. */
    nilaiPesananRata: money.nullable(),
  }),
});
export type EcomDashboardAnalitikView = z.infer<typeof ecomDashboardAnalitikViewSchema>;

/** Channel bayar GATEWAY untuk pembeli portal — channel AKTIF konfigurasi
 * AKTIF pasangan CFG-PGW-01 (keputusan pemilik 2026-11-19: checkout
 * menyandingkan channel yang diaktifkan admin; fee dibekukan PGW dari kolom
 * channel — tampil di sini hanya utk info, bukan dihitung FE). */
export const ecomChannelBayarViewSchema = z.object({
  idPgwKonfigurasiVendor: z.number().int(),
  idPgwChannel: z.number().int(),
  /** Kode channel vendor (bca_va, gopay, qris, …). */
  kodeChannel: z.string(),
  /** Nama tampil channel (bagian definisi katalog vendor). */
  nama: z.string(),
  /** Kode master metode bayar CORE terpetakan (BR06 — KARTU/LAINNYA/QRIS/TRANSFER). */
  kodeMetodeBayar: z.string(),
  feeJenis: z.enum(["TANPA", "PERSEN", "NOMINAL", "CAMPURAN"]),
  feePersen: money.nullable(),
  feeNominal: money.nullable(),
});
export type EcomChannelBayarView = z.infer<typeof ecomChannelBayarViewSchema>;

/** Layar pembayaran GATEWAY milik pesanan (keputusan pemilik 2026-11-19):
 *  VA/QRIS yang digenerate vendor dibaca dari pgw_transaksi.detail_vendor
 *  (subset display) — milik dicek BR03 di service; jenis menentukan layar:
 *  VA (vaNumber) / QRIS (qrString) / SNAP (urlBayar) / TIDAK_ADA (intent
 *  gagal — bayar lagi). `nilaiTotal` = basis; `totalBayar` = nilaiTotal +
 *  biayaLayanan (gross yang ditagih vendor). */
export const ecomPembayaranGatewayViewSchema = z.object({
  nomor: z.string(),
  gatewayRef: z.string().nullable(),
  statusBayar: z.enum(STATUS_BAYAR_ECOM),
  kodeChannel: z.string().nullable(),
  namaChannel: z.string().nullable(),
  jenis: z.enum(["VA", "QRIS", "SNAP", "TIDAK_ADA"]),
  vaBank: z.string().nullable(),
  vaNumber: z.string().nullable(),
  qrString: z.string().nullable(),
  urlBayar: z.string().nullable(),
  nilaiSubtotal: money,
  diskonKupon: money,
  ongkir: money,
  poinDitukar: z.number().int(),
  biayaLayanan: money,
  nilaiTotal: money,
  totalBayar: money,
  waktuKadaluarsa: nullableIso,
});
export type EcomPembayaranGatewayView = z.infer<typeof ecomPembayaranGatewayViewSchema>;
