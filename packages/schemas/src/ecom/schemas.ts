/**
 * Schema zod modul ECOM — SATU sumber validasi FE (portal + backoffice) & BE
 * (guard G4/G5/G6). Sumber: live DB (varchar→max; CHECK→superRefine berkode
 * ECOM-xxx) + analisa v3 §5.2. Partial unique via API; nominal money = number.
 */
import { z } from "zod";

import { idRefSchema, moneySchema } from "../inv";
import {
  BADGE_KATALOG_ECOM,
  JENIS_KUPON_ECOM,
  METODE_BAYAR_ECOM,
  STATUS_KATEGORI_ECOM,
} from "./tipe";

const entityIdSchema = z.string().uuid();

/* ------------------------------------------------------------------ */
/* STOREFRONT — publik (F01)                                          */
/* ------------------------------------------------------------------ */

export const ecomKatalogCardViewPemilih = z.object({
  id: z.number().int(),
  entityId: entityIdSchema,
  slug: z.string(),
  judul: z.string(),
  hargaWeb: moneySchema,
  badge: z.enum(BADGE_KATALOG_ECOM).nullable(),
  ratingRataCache: moneySchema.nullable(),
  ulasanCountCache: z.number().int().nullable(),
  terjualCache: z.number().int().nullable(),
});

/* ------------------------------------------------------------------ */
/* KERANJANG (F03) — member via JWT, tamu via sesi_ref                */
/* ------------------------------------------------------------------ */

export const ecomKeranjangItemTambahSchema = z.object({
  slug: z.string().trim().min(1).max(200),
  qty: z.number().int().min(1, "Qty minimal 1.").max(999),
  varianLabel: z.string().trim().max(300).nullish(),
});
export type EcomKeranjangItemTambah = z.infer<typeof ecomKeranjangItemTambahSchema>;

export const ecomKeranjangItemUbahSchema = z.object({
  qty: z.number().int().min(0).max(999),
});
export type EcomKeranjangItemUbah = z.infer<typeof ecomKeranjangItemUbahSchema>;

export const ecomKeranjangKuponSchema = z.object({
  kode: z.string().trim().min(1, "Kode kupon wajib.").max(50),
});
export type EcomKeranjangKupon = z.infer<typeof ecomKeranjangKuponSchema>;

/** Header sesi klien (tamu) — x-device-key; member diketahui dari JWT. */
export const sesiKlienHeaderSchema = z.object({
  "x-device-key": z.string().trim().min(8, "Sesi perangkat wajib.").max(150),
});

/* ------------------------------------------------------------------ */
/* CHECKOUT (F05/F14) — ongkir SHP live + pesanan WO                   */
/* ------------------------------------------------------------------ */

export const ecomOngkirHitungSchema = z.object({
  idCoreKelurahanKirim: z.number().int().min(1, "Kelurahan tujuan wajib."),
  /** Fallback saja — server menghitung berat dari keranjang pembeli (Σ berat master). */
  beratGramTotal: z.number().int().min(1, "Berat total wajib.").optional(),
});
export type EcomOngkirHitung = z.infer<typeof ecomOngkirHitungSchema>;

export const ecomCheckoutSchema = z
  .object({
    penerima: z.string().trim().min(1, "Nama penerima wajib.").max(100),
    telepon: z.string().trim().min(1, "Telepon wajib.").max(50),
    alamatKirim: z.string().trim().min(1, "Alamat wajib.").max(300),
    idCoreKelurahanKirim: z.number().int().min(1, "Kelurahan tujuan wajib."),
    kodePosKirim: z.string().trim().max(50).nullish(),
    /** Opsi kurir terpilih dari kalkulasi live — pasangan wajib dengan ref. */
    kalkulasiRef: z.string().trim().min(1).max(150),
    opsiRef: z.string().trim().min(1).max(150),
    /** Snapshot kurir terpilih (identifikasi opsi) — harga FINAL dihitung
     *  ulang server dari kalkulasi SHP (ECOM-BR12 — FE tidak menetap harga). */
    kodeKurir: z.string().trim().min(1).max(50),
    kodeLayanan: z.string().trim().min(1).max(50),
    metodeBayar: z.enum(METODE_BAYAR_ECOM),
    /** Channel bayar GATEWAY pilihan pembeli — id pgw_channel AKTIF dari
     *  `GET /ecom/checkout/channel-bayar` (keputusan pemilik 2026-11-19:
     *  checkout menyandingkan channel yang diaktifkan admin). Absen → server
     *  memilih channel AKTIF pertama konfigurasi AKTIF (fallback klien lama);
     *  ditolak berkode bila tidak ada channel AKTIF / id tak sah (PGW-003). */
    idPgwChannel: z.number().int().positive().nullish(),
    poinDitukar: z.number().int().min(0).default(0),
    catatan: z.string().trim().max(300).nullish(),
  })
  .superRefine((v, ctx) => {
    if (v.metodeBayar === "GATEWAY" && v.poinDitukar > 0) {
      // poin hanya untuk transfer manual pada rilis ini — sederhanakan.
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["poinDitukar"],
        message: "Penukaran poin hanya tersedia pada metode transfer manual.",
      });
    }
    if (v.metodeBayar !== "GATEWAY" && v.idPgwChannel != null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["idPgwChannel"],
        message: "Channel gateway hanya relevan pada metode pembayaran gateway.",
      });
    }
  });
export type EcomCheckout = z.infer<typeof ecomCheckoutSchema>;

/* ------------------------------------------------------------------ */
/* PEMBAYARAN (F06) — bukti transfer manual + keputusan CS             */
/* ------------------------------------------------------------------ */

export const ecomBuktiTransferSchema = z.object({
  buktiFileId: z.number().int().min(1, "Bukti transfer wajib (ECOM-BR17)."),
  referensiBank: z.string().trim().max(150).nullish(),
});
export type EcomBuktiTransfer = z.infer<typeof ecomBuktiTransferSchema>;

export const ecomVerifikasiBayarSchema = z.object({
  version: z.number().int().min(1, "Version wajib."),
  terima: z.boolean(),
  alasan: z.string().trim().max(300).nullish(),
});
export type EcomVerifikasiBayar = z.infer<typeof ecomVerifikasiBayarSchema>;

/* ------------------------------------------------------------------ */
/* PESANAN (F07/F08/F15) — batal, kirim, refund, konfirmasi terima     */
/* ------------------------------------------------------------------ */

export const ecomPesananBatalSchema = z
  .object({
    version: z.number().int().min(1, "Version wajib."),
    alasanBatal: z.string().trim().min(1, "Alasan batal wajib (ECOM-BR04).").max(300),
  })
  .superRefine((v, ctx) => {
    if (!v.alasanBatal.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["alasanBatal"],
        message: "Alasan batal wajib (ECOM-BR04).",
      });
    }
  });
export type EcomPesananBatal = z.infer<typeof ecomPesananBatalSchema>;

export const ecomKirimBookingSchema = z.object({
  version: z.number().int().min(1, "Version wajib."),
  /** Ambang CFG-SHP-04 — approval manajer di sisi SHP menangani guard. */
});
export type EcomKirimBooking = z.infer<typeof ecomKirimBookingSchema>;

export const ecomResiManualSchema = z.object({
  version: z.number().int().min(1, "Version wajib."),
  resi: z.string().trim().min(1, "Nomor resi wajib.").max(150),
  trackingLink: z.string().trim().max(300).nullish(),
});
export type EcomResiManual = z.infer<typeof ecomResiManualSchema>;

export const ecomRefundAjukanSchema = z.object({
  alasan: z.string().trim().min(1, "Alasan refund wajib.").max(300),
  itemAlasan: z.string().trim().max(300).nullish(),
});
export type EcomRefundAjukan = z.infer<typeof ecomRefundAjukanSchema>;

export const ecomRefundKeputusanSchema = z
  .object({
    version: z.number().int().min(1, "Version wajib."),
    aksi: z.enum(["SETUJUI", "TOLAK", "TANDAI_DIBAYAR"]),
    alasanKeputusan: z.string().trim().max(300).nullish(),
  })
  .superRefine((v, ctx) => {
    if ((v.aksi === "TOLAK" || v.aksi === "SETUJUI") && !v.alasanKeputusan?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["alasanKeputusan"],
        message: "Keputusan setujui/tolak wajib alasan (ECOM-BR04/BR10).",
      });
    }
  });
export type EcomRefundKeputusan = z.infer<typeof ecomRefundKeputusanSchema>;

export const ecomKonfirmasiTerimaSchema = z.object({
  version: z.number().int().min(1, "Version wajib."),
});
export type EcomKonfirmasiTerima = z.infer<typeof ecomKonfirmasiTerimaSchema>;

/* ------------------------------------------------------------------ */
/* MEMBER (F09/F12/F16/F17)                                            */
/* ------------------------------------------------------------------ */

export const ecomMemberDaftarSchema = z.object({
  email: z.string().trim().email("Email tidak valid.").max(150),
  nama: z.string().trim().min(1, "Nama wajib.").max(100),
  telepon: z.string().trim().max(50).nullish(),
  sandi: z.string().min(8, "Sandi minimal 8 karakter.").max(72),
});
export type EcomMemberDaftar = z.infer<typeof ecomMemberDaftarSchema>;

export const ecomMemberLupaSandiSchema = z.object({
  email: z.string().trim().email("Email tidak valid.").max(150),
});
export type EcomMemberLupaSandi = z.infer<typeof ecomMemberLupaSandiSchema>;

export const ecomMemberResetSandiSchema = z.object({
  token: z.string().trim().min(10, "Token reset wajib.").max(150),
  sandiBaru: z.string().min(8, "Sandi minimal 8 karakter.").max(72),
});
export type EcomMemberResetSandi = z.infer<typeof ecomMemberResetSandiSchema>;

export const ecomMemberProfilSchema = z.object({
  version: z.number().int().min(1, "Version wajib."),
  nama: z.string().trim().min(1).max(100),
  telepon: z.string().trim().max(50).nullish(),
});
export type EcomMemberProfil = z.infer<typeof ecomMemberProfilSchema>;

export const ecomAlamatSchema = z.object({
  penerima: z.string().trim().min(1, "Penerima wajib.").max(100),
  telepon: z.string().trim().min(1, "Telepon wajib.").max(50),
  label: z.string().trim().max(50).nullish(),
  idCoreProvinsi: z.number().int().min(1, "Provinsi wajib."),
  idCoreKota: z.number().int().min(1, "Kota wajib."),
  idCoreKecamatan: z.number().int().min(1, "Kecamatan wajib."),
  idCoreKelurahan: z.number().int().min(1, "Kelurahan wajib."),
  kodePos: z.string().trim().max(50).nullish(),
  alamatLengkap: z.string().trim().min(1, "Alamat lengkap wajib.").max(300),
  tandaUtama: z.boolean().default(false),
});
export type EcomAlamat = z.infer<typeof ecomAlamatSchema>;

export const ecomAlamatUpdateSchema = ecomAlamatSchema.partial().extend({
  version: z.number().int().min(1, "Version wajib."),
});
export type EcomAlamatUpdate = z.infer<typeof ecomAlamatUpdateSchema>;

export const ecomWishlistToggleSchema = z.object({
  slug: z.string().trim().min(1).max(200),
});
export type EcomWishlistToggle = z.infer<typeof ecomWishlistToggleSchema>;

/* ------------------------------------------------------------------ */
/* REVIEW (F10) — buat member + moderasi backoffice                    */
/* ------------------------------------------------------------------ */

export const ecomReviewBuatSchema = z
  .object({
    nomorPesanan: z.string().trim().min(1, "Nomor pesanan wajib (bukti transaksi)."),
    slugProduk: z.string().trim().min(1).max(200),
    rating: z.number().int().min(1, "Rating 1–5.").max(5, "Rating 1–5."),
    isi: z.string().trim().min(1, "Isi ulasan wajib.").max(5000),
  })
  .superRefine((v, ctx) => {
    if (v.rating < 1 || v.rating > 5) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["rating"], message: "Rating 1–5 (ECOM-016)." });
    }
  });
export type EcomReviewBuat = z.infer<typeof ecomReviewBuatSchema>;

export const ecomReviewModerasiSchema = z
  .object({
    version: z.number().int().min(1, "Version wajib."),
    aksi: z.enum(["TAYANGKAN", "SEMBUNYIKAN"]),
    alasanModerasi: z.string().trim().max(300).nullish(),
  })
  .superRefine((v, ctx) => {
    if (v.aksi === "SEMBUNYIKAN" && !v.alasanModerasi?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["alasanModerasi"],
        message: "Menyembunyikan ulasan wajib alasan (ECOM-BR04).",
      });
    }
  });
export type EcomReviewModerasi = z.infer<typeof ecomReviewModerasiSchema>;

export const ecomReviewBalasSchema = z.object({
  version: z.number().int().min(1, "Version wajib."),
  balasan: z.string().trim().min(1, "Balasan wajib.").max(5000),
});
export type EcomReviewBalas = z.infer<typeof ecomReviewBalasSchema>;

/* ------------------------------------------------------------------ */
/* BACKOFFICE — kategori/katalog/kupon/flash/banner (F01/F04/F18/F19)  */
/* ------------------------------------------------------------------ */

export const ecomKategoriSchema = z.object({
  nama: z.string().trim().min(1, "Nama wajib.").max(100),
  labelPendek: z.string().trim().max(50).nullish(),
  deskripsi: z.string().trim().max(300).nullish(),
  urutan: z.number().int().min(0).default(0),
  status: z.enum(STATUS_KATEGORI_ECOM).default("AKTIF"),
  // Thumbnail opsional (null = hapus thumbnail) — referensi core_files (ddl/80).
  fileId: z.number().int().positive().nullish(),
});
export type EcomKategori = z.infer<typeof ecomKategoriSchema>;

export const ecomKategoriUpdateSchema = ecomKategoriSchema.partial().extend({
  version: z.number().int().min(1, "Version wajib."),
});
export type EcomKategoriUpdate = z.infer<typeof ecomKategoriUpdateSchema>;

export const ecomKatalogBentukSchema = z.object({
  idInvProduk: z.number().int().min(1, "Produk INV wajib."),
  judul: z.string().trim().min(1, "Judul wajib.").max(200),
  deskripsi: z.string().trim().max(20000).nullish(),
  sumberHarga: z.enum(["MANUAL", "PRICELIST"]).default("MANUAL"),
  hargaWeb: moneySchema.nullish(),
  idEcomKategori: z.number().int().min(1).nullish(),
  batasTampilStok: z.number().int().min(0).max(999).default(5),
  badge: z.enum(BADGE_KATALOG_ECOM).nullish(),
  preOrder: z.boolean().default(false),
  catatanPreOrder: z.string().trim().max(300).nullish(),
  highlights: z.array(z.string().trim().min(1).max(200)).max(6).default([]),
  status: z.enum(["DRAFT", "PUBLIK", "TERSEMBUNYI"]).default("DRAFT"),
});
export type EcomKatalogBentuk = z.infer<typeof ecomKatalogBentukSchema>;

export const ecomKatalogUpdateSchema = ecomKatalogBentukSchema.partial().extend({
  version: z.number().int().min(1, "Version wajib."),
});
export type EcomKatalogUpdate = z.infer<typeof ecomKatalogUpdateSchema>;

export const ecomKatalogMediaSchema = z.object({
  fileId: z.number().int().min(1, "fileId media wajib."),
  jenis: z.enum(["GAMBAR", "VIDEO"]),
  alt: z.string().trim().max(300).nullish(),
});
export type EcomKatalogMedia = z.infer<typeof ecomKatalogMediaSchema>;

const ecomKuponBaseSchema = z
  .object({
    kode: z
      .string()
      .trim()
      .min(1, "Kode wajib.")
      .max(50)
      .refine((v) => v === v.toUpperCase(), "Kode kupon harus UPPERCASE."),
    nama: z.string().trim().min(1, "Nama wajib.").max(100),
    jenis: z.enum(JENIS_KUPON_ECOM),
    persen: moneySchema.nullish(),
    nilai: moneySchema.nullish(),
    nilaiMaks: moneySchema.nullish(),
    syaratMinimum: moneySchema.default(0),
    periodeMulai: z.string().trim().min(1).max(10),
    periodeBerakhir: z.string().trim().min(1).max(10),
    kuotaTotal: z.number().int().min(1).max(1000000),
    kuotaPerPelanggan: z.number().int().min(1).max(100).default(1),
    idEcomKatalogOnline: z.number().int().min(1).nullish(),
    status: z.enum(["DRAFT", "AKTIF"]).default("DRAFT"),
  });
export const ecomKuponBentukSchema = ecomKuponBaseSchema.superRefine((v, ctx) => {
  if (v.jenis === "PERSEN" && (v.persen == null || v.persen <= 0 || v.persen > 100)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["persen"], message: "Persen wajib 1–100." });
  }
  if (v.jenis === "NOMINAL" && (v.nilai == null || v.nilai <= 0)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["nilai"], message: "Nilai nominal wajib > 0." });
  }
  if (v.periodeBerakhir < v.periodeMulai) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["periodeBerakhir"], message: "Periode berakhir < mulai." });
  }
});
export type EcomKuponBentuk = z.infer<typeof ecomKuponBentukSchema>;

export const ecomKuponUpdateSchema = ecomKuponBaseSchema.partial().extend({
  version: z.number().int().min(1, "Version wajib."),
});
export type EcomKuponUpdate = z.infer<typeof ecomKuponUpdateSchema>;

export const ecomAksiVersionSchema = z.object({
  version: z.number().int().min(1, "Version wajib."),
  alasan: z.string().trim().max(300).nullish(),
});
export type EcomAksiVersion = z.infer<typeof ecomAksiVersionSchema>;

/** Items flash — item kampanye referensi katalog by id (FK ecom_katalog_online.id). */
export const ecomFlashItemsSchema = z
  .array(
    z.object({
      idEcomKatalogOnline: idRefSchema,
      hargaFlash: moneySchema.positive("Harga flash > 0."),
      kuota: z.number().int().min(1).max(10000),
    }),
  )
  .min(1, "Minimal 1 item flash.");

export const ecomFlashBentukSchema = z
  .object({
    judul: z.string().trim().min(1, "Judul wajib.").max(100),
    periodeMulai: z.string().datetime({ offset: true }),
    periodeBerakhir: z.string().datetime({ offset: true }),
    items: ecomFlashItemsSchema,
    status: z.enum(["DRAFT", "TERJADWAL"]).default("DRAFT"),
  })
  .superRefine((v, ctx) => {
    if (v.periodeBerakhir <= v.periodeMulai) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["periodeBerakhir"],
        message: "Periode berakhir ≤ mulai.",
      });
    }
    const idsKatalog = v.items.map((i) => i.idEcomKatalogOnline);
    if (idsKatalog.some((idc, idx) => idsKatalog.indexOf(idc) !== idx)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["items"],
        message: "Produk duplikat dalam daftar item flash.",
      });
    }
  });
export type EcomFlashBentuk = z.infer<typeof ecomFlashBentukSchema>;

const ecomBannerBaseSchema = z
  .object({
    judul: z.string().trim().min(1, "Judul wajib.").max(100),
    posisi: z.enum(["HERO", "STRIP", "KATEGORI"]),
    fileId: z.number().int().min(1, "Gambar banner wajib."),
    tautan: z.string().trim().max(300).nullish(),
    idEcomKupon: z.number().int().min(1).nullish(),
    // Opsional (tanpa default 0) — POST tanpa `urutan` → BE auto-assign
    // max(urutan)+1 per posisi (default 0 lama selalu 409 ECOM-001 bila
    // posisi itu sudah punya banner berurutan 0).
    urutan: z.number().int().min(0).optional(),
    periodeMulai: z.string().trim().min(1).max(10).nullish(),
    periodeBerakhir: z.string().trim().min(1).max(10).nullish(),
    status: z.enum(["AKTIF", "NONAKTIF"]).default("AKTIF"),
  });
export const ecomBannerBentukSchema = ecomBannerBaseSchema.superRefine((v, ctx) => {
  if (v.periodeMulai && v.periodeBerakhir && v.periodeBerakhir < v.periodeMulai) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["periodeBerakhir"], message: "Periode berakhir < mulai." });
  }
});
export type EcomBannerBentuk = z.infer<typeof ecomBannerBentukSchema>;

export const ecomBannerUpdateSchema = ecomBannerBaseSchema.partial().extend({
  version: z.number().int().min(1, "Version wajib."),
});
export type EcomBannerUpdate = z.infer<typeof ecomBannerUpdateSchema>;

export const ecomMemberBlokirSchema = z
  .object({
    version: z.number().int().min(1, "Version wajib."),
    status: z.enum(["AKTIF", "DIBLOKIR"]),
    alasan: z.string().trim().max(300).nullish(),
  })
  .superRefine((v, ctx) => {
    if (v.status === "DIBLOKIR" && !v.alasan?.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["alasan"], message: "Blokir member wajib alasan." });
    }
  });
export type EcomMemberBlokir = z.infer<typeof ecomMemberBlokirSchema>;

export const ecomPoinKoreksiSchema = z
  .object({
    jumlah: z.number().int().refine((v) => v !== 0, "Koreksi ≠ 0."),
    catatan: z.string().trim().min(1, "Koreksi wajib catatan (ck ledger).").max(300),
  })
  .superRefine((v, ctx) => {
    if (!v.catatan.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["catatan"], message: "Koreksi wajib catatan." });
    }
  });
export type EcomPoinKoreksi = z.infer<typeof ecomPoinKoreksiSchema>;

/* ------------------------------------------------------------------ */
/* PENGATURAN CFG-ECOM (F11)                                           */
/* ------------------------------------------------------------------ */

export const ecomPengaturanUbahSchema = z.object({
  paramKey: z.string().trim().min(1).max(50),
  paramValue: z.string().trim().max(20000),
});
export type EcomPengaturanUbah = z.infer<typeof ecomPengaturanUbahSchema>;
