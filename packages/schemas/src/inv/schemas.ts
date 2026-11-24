/**
 * Skema zod modul INVENTORY — DTO form/UI & validasi backend (SATU SUMBER).
 *
 * Aturan BR di sini memakai pesan berkode kebutuhan analisa (STD-10): SKU
 * unik via API (partial-unique DB), qty > 0 (ck_inv_gerakan_qty_diminta),
 * sumber ≠ tujuan (ck_inv_gerakan_lokasi_beda), kedaluwarsa > produksi
 * (ck_inv_lot_serial_tanggal), maks > min (ck_inv_produk_maks), faktor > 0
 * (ck_inv_unit_konversi_faktor), total landed > 0 (ck_inv_landed_total).
 */
import { z } from "zod";

import {
  DASAR_ALOKASI,
  FREKUENSI_HITUNG,
  JENIS_GERAKAN,
  JENIS_LOKASI,
  JENIS_PENYESUAIAN,
  METODE_VALUASI,
  PELACAKAN,
  STATUS_AKTIF,
  SISTEM_VALUASI,
  TIPE_ATRIBUT,
  TIPE_PRODUK,
  hitungSelisih,
} from "./tipe";

/* ------------------------------------------------------------------ */
/* Primitif                                                            */
/* ------------------------------------------------------------------ */

/** Uang/nilai numeric(18,4) — mapper API mengonversi numeric PG → number. */
export const moneySchema = z.number().min(0).max(999_999_999_999).finite();
/** Nilai bertanda (selisih). */
export const moneySignedSchema = z
  .number()
  .min(-999_999_999_999)
  .max(999_999_999_999)
  .finite();
/** Rasio numeric(18,6). */
export const rasioSchema = z.number().positive("Rasio harus > 0");
/** Qty integer (aturan K-06: qty = integer, presisi via UOM terkecil). */
export const qtySchema = z.number().int("Qty harus bilangan bulat");
/** Tanggal-waktu ISO 8601 (input form datetime-local). */
export const tanggalSchema = z.string().min(1);

/** ID opsi master (picker) — angka positif. */
export const idRefSchema = z.number().int().positive("Pilih salah satu opsi.");

/* ------------------------------------------------------------------ */
/* Master — kategori, unit, produk, gudang, lokasi, lot                */
/* ------------------------------------------------------------------ */

export const kategoriProdukCreateSchema = z.object({
  nama: z.string().trim().min(1, "Nama kategori wajib.").max(100),
  idKategoriInduk: idRefSchema.nullish(),
  metodeValuasi: z.enum(METODE_VALUASI).default("STANDAR"),
  sistemValuasi: z.enum(SISTEM_VALUASI).default("PERPETUAL"),
  kebijakanPelacakan: z.enum(PELACAKAN).default("TANPA"),
  kebijakanKedaluwarsa: z.boolean().default(false),
  status: z.enum(STATUS_AKTIF).default("AKTIF"),
});
export type KategoriProdukCreate = z.infer<typeof kategoriProdukCreateSchema>;

/** Update = create parsial + version (If-Match). */
export const kategoriProdukUpdateSchema = kategoriProdukCreateSchema
  .partial()
  .extend({ version: z.number().int().min(1) });
export type KategoriProdukUpdate = z.infer<typeof kategoriProdukUpdateSchema>;

export const unitUkurCreateSchema = z.object({
  kode: z
    .string()
    .trim()
    .min(1, "Kode unit wajib.")
    .max(50)
    .regex(/^[A-Za-z0-9_.-]+$/, "Kode: huruf/angka/. _ -"),
  nama: z.string().trim().min(1, "Nama unit wajib.").max(100),
  kategoriUom: z.string().trim().min(1).max(50).default("UNIT"),
  status: z.enum(STATUS_AKTIF).default("AKTIF"),
});
export type UnitUkurCreate = z.infer<typeof unitUkurCreateSchema>;

export const unitUkurUpdateSchema = unitUkurCreateSchema
  .partial()
  .extend({ version: z.number().int().min(1) });
export type UnitUkurUpdate = z.infer<typeof unitUkurUpdateSchema>;

/**
 * Konversi satuan (patch 05) — pasangan berarah: 1 unitDari = faktor ×
 * unitKe (1 DUS = 12 PCS). Kedua unit wajib satu kategori UOM (validasi
 * service — tak mungkin sebagai CHECK lintas tabel).
 */
const unitKonversiBaseSchema = z.object({
  idUnitDari: idRefSchema,
  idUnitKe: idRefSchema,
  faktor: rasioSchema,
  status: z.enum(STATUS_AKTIF).default("AKTIF"),
});

export const unitKonversiCreateSchema = unitKonversiBaseSchema.refine(
  (v) => v.idUnitDari !== v.idUnitKe,
  { message: "Unit asal dan tujuan tidak boleh sama.", path: ["idUnitKe"] },
);
export type UnitKonversiCreate = z.infer<typeof unitKonversiCreateSchema>;

export const unitKonversiUpdateSchema = unitKonversiBaseSchema
  .partial()
  .extend({ version: z.number().int().min(1) });
export type UnitKonversiUpdate = z.infer<typeof unitKonversiUpdateSchema>;

/** Pasangan nilai atribut utk entry varian tunggal (D-38). */
export const varianNilaiItemSchema = z.object({
  idInvAtribut: idRefSchema,
  idInvNilaiAtribut: idRefSchema,
});
export type VarianNilaiItem = z.infer<typeof varianNilaiItemSchema>;

const produkBaseSchema = z.object({
  kodeProduk: z
    .string()
    .trim()
    .min(1, "SKU wajib.")
    .max(50)
    .regex(/^[A-Za-z0-9_.-]+$/, "SKU: huruf/angka/. _ -"),
  nama: z.string().trim().min(1, "Nama produk wajib.").max(100),
  tipe: z.enum(TIPE_PRODUK).default("BARANG"),
  idInvKategoriProduk: idRefSchema,
  idInvUnitUkur: idRefSchema,
  jejakStok: z.boolean().default(true),
  barcode: z.string().trim().max(50).nullish(),
  hargaJual: moneySchema.nullish(),
  hargaBiaya: moneySchema.nullish(),
  stokMinimum: qtySchema.min(0).default(0),
  stokMaksimum: qtySchema.min(0).nullish(),
  reorderAktif: z.boolean().default(false),
  /** Template induk varian (pola Odoo D-17) — varian tidak boleh jadi induk. */
  adalahIndukVarian: z.boolean().default(false),
  beratGram: qtySchema.min(0).nullish(),
  volumeCm3: qtySchema.min(0).nullish(),
  keterangan: z.string().max(5000).nullish(),
  status: z.enum(STATUS_AKTIF).default("AKTIF"),
  /** Entry varian langsung (opsional) — D-38: kunci kanonik dibentuk app. */
  varian: z
    .object({
      idInvProdukInduk: idRefSchema,
      nilai: z
        .array(varianNilaiItemSchema)
        .min(1, "Varian wajib membawa minimal satu nilai atribut.")
        .max(20, "Maksimal 20 pasangan atribut-nilai per varian."),
    })
    .nullish(),
});

export const produkCreateSchema = produkBaseSchema
  .refine((v) => v.stokMaksimum == null || v.stokMaksimum > v.stokMinimum, {
    message: "Stok maksimum harus lebih besar dari stok minimum.",
    path: ["stokMaksimum"],
  })
  .refine((v) => v.tipe !== "JASA" || !v.jejakStok, {
    message: "Jasa tidak menjejak stok (tanpa gerakan).",
    path: ["jejakStok"],
  });
export type ProdukCreate = z.infer<typeof produkCreateSchema>;

export const produkUpdateSchema = produkBaseSchema
  .partial()
  .omit({ kodeProduk: true })
  .extend({ version: z.number().int().min(1) });
export type ProdukUpdate = z.infer<typeof produkUpdateSchema>;

/* — Varian (patch 03) — */

export const produkIndukCreateSchema = z.object({
  kode: z
    .string()
    .trim()
    .min(1, "Kode induk wajib.")
    .max(50)
    .regex(/^[A-Za-z0-9_.-]+$/, "Kode: huruf/angka/. _ -"),
  nama: z.string().trim().min(1, "Nama induk wajib.").max(100),
  deskripsi: z.string().max(5000).nullish(),
  idInvKategoriProduk: idRefSchema,
  idInvUnitUkur: idRefSchema,
  status: z.enum(STATUS_AKTIF).default("AKTIF"),
});
export type ProdukIndukCreate = z.infer<typeof produkIndukCreateSchema>;

export const produkIndukUpdateSchema = produkIndukCreateSchema
  .partial()
  .extend({ version: z.number().int().min(1) });
export type ProdukIndukUpdate = z.infer<typeof produkIndukUpdateSchema>;

/** Baris konfigurasi atribut pada induk (LINE — wajib + urutan). */
export const indukAtributItemSchema = z.object({
  idInvAtribut: idRefSchema,
  wajib: z.boolean().default(true),
  urutan: qtySchema.min(0).default(0),
});
export type IndukAtributItem = z.infer<typeof indukAtributItemSchema>;

/** Simpan konfigurasi atribut induk — REPLACE semua baris (satu UoW). */
export const indukAtributReplaceSchema = z.object({
  items: z.array(indukAtributItemSchema).max(20, "Maksimal 20 atribut per induk."),
  version: z.number().int().min(1),
});
export type IndukAtributReplace = z.infer<typeof indukAtributReplaceSchema>;

export const atributCreateSchema = z.object({
  kode: z
    .string()
    .trim()
    .min(1, "Kode atribut wajib.")
    .max(50)
    .regex(/^[A-Za-z0-9_.-]+$/, "Kode: huruf/angka/. _ -"),
  nama: z.string().trim().min(1, "Nama atribut wajib.").max(100),
  tipeInput: z.enum(TIPE_ATRIBUT).default("PILIHAN"),
  status: z.enum(STATUS_AKTIF).default("AKTIF"),
});
export type AtributCreate = z.infer<typeof atributCreateSchema>;

export const atributUpdateSchema = atributCreateSchema
  .partial()
  .extend({ version: z.number().int().min(1) });
export type AtributUpdate = z.infer<typeof atributUpdateSchema>;

export const nilaiAtributCreateSchema = z.object({
  idInvAtribut: idRefSchema,
  nilai: z.string().trim().min(1, "Nilai wajib.").max(100),
  urutan: qtySchema.min(0).default(0),
  status: z.enum(STATUS_AKTIF).default("AKTIF"),
});
export type NilaiAtributCreate = z.infer<typeof nilaiAtributCreateSchema>;

export const nilaiAtributUpdateSchema = nilaiAtributCreateSchema
  .partial()
  .extend({ version: z.number().int().min(1) });
export type NilaiAtributUpdate = z.infer<typeof nilaiAtributUpdateSchema>;

/**
 * Generate varian dari kombinasi nilai atribut PILIHAN induk.
 * `kombinasi` = daftar pasangan nilai atribut (satu nilai per atribut wajib).
 */
export const varianGenerateSchema = z.object({
  kombinasi: z
    .array(
      z.object({
        idInvAtribut: idRefSchema,
        idInvNilaiAtribut: idRefSchema,
      }),
    )
    .min(1, "Minimal satu kombinasi nilai.")
    .max(200, "Maksimal 200 varian per proses."),
  hargaJual: moneySchema.nullish(),
  hargaBiaya: moneySchema.nullish(),
});
export type VarianGenerate = z.infer<typeof varianGenerateSchema>;

export const gudangCreateSchema = z.object({
  kode: z
    .string()
    .trim()
    .min(1, "Kode gudang wajib.")
    .max(50)
    .regex(/^[A-Za-z0-9_.-]+$/, "Kode: huruf/angka/. _ -"),
  nama: z.string().trim().min(1, "Nama gudang wajib.").max(100),
  kodeSatuan: z.string().trim().max(50).nullish(),
  alamat: z.string().trim().max(300).nullish(),
  // Referensi wilayah CORE (ddl/48) — kelurahan daun via WilayahPicker;
  // rantai provinsi/kota/kecamatan + kode pos diresolusi server dari master.
  idCoreKelurahan: idRefSchema.nullish(),
  // Koordinat — syarat kurir instant SHP (opsional di master, wajib di pakai).
  latitude: z.number().min(-90, "Latitude -90..90.").max(90, "Latitude -90..90.").nullish(),
  longitude: z.number().min(-180, "Longitude -180..180.").max(180, "Longitude -180..180.").nullish(),
  status: z.enum(STATUS_AKTIF).default("AKTIF"),
});
export type GudangCreate = z.infer<typeof gudangCreateSchema>;

export const gudangUpdateSchema = gudangCreateSchema
  .partial()
  .extend({ version: z.number().int().min(1) });
export type GudangUpdate = z.infer<typeof gudangUpdateSchema>;

const lokasiStokBaseSchema = z.object({
  kode: z
    .string()
    .trim()
    .min(1, "Kode lokasi wajib.")
    .max(50)
    .regex(/^[A-Za-z0-9_.-]+$/, "Kode: huruf/angka/. _ -"),
  nama: z.string().trim().min(1, "Nama lokasi wajib.").max(100),
  jenis: z.enum(JENIS_LOKASI).default("INTERNAL"),
  idInvGudang: idRefSchema.nullish(),
  idLokasiInduk: idRefSchema.nullish(),
  status: z.enum(STATUS_AKTIF).default("AKTIF"),
});

export const lokasiStokCreateSchema = lokasiStokBaseSchema.refine(
  (v) => v.jenis !== "INTERNAL" || v.idInvGudang != null,
  {
    message: "Lokasi INTERNAL wajib punya gudang induk.",
    path: ["idInvGudang"],
  },
);
export type LokasiStokCreate = z.infer<typeof lokasiStokCreateSchema>;

export const lokasiStokUpdateSchema = lokasiStokBaseSchema
  .partial()
  .extend({ version: z.number().int().min(1) });
export type LokasiStokUpdate = z.infer<typeof lokasiStokUpdateSchema>;

export const lotSerialCreateSchema = z
  .object({
    idInvProduk: idRefSchema,
    kode: z.string().trim().min(1, "Kode lot/serial wajib.").max(100),
    barcode: z.string().trim().max(50).nullish(),
    tanggalProdiksi: tanggalSchema.nullish(),
    tanggalKedaluwarsa: tanggalSchema.nullish(),
  })
  .refine(
    (v) =>
      !v.tanggalKedaluwarsa ||
      !v.tanggalProdiksi ||
      v.tanggalKedaluwarsa > v.tanggalProdiksi,
    {
      message: "Tanggal kedaluwarsa harus setelah tanggal produksi.",
      path: ["tanggalKedaluwarsa"],
    },
  );
export type LotSerialCreate = z.infer<typeof lotSerialCreateSchema>;

/* ------------------------------------------------------------------ */
/* Operasi — gerakan stok                                              */
/* ------------------------------------------------------------------ */

/**
 * Buat gerakan manual/draft (penerimaan langsung, transfer, scrap manual).
 * `nomorDokumen` DIBANGKITKAN SERVER via penomoran (INV-BR01) — tidak di-input.
 */
export const gerakanCreateSchema = z
  .object({
    jenis: z.enum(JENIS_GERAKAN),
    idInvProduk: idRefSchema,
    idInvLotSerial: idRefSchema.nullish(),
    idInvUnitUkur: idRefSchema,
    qtyDiminta: qtySchema.positive("Qty diminta harus > 0."),
    idLokasiSumber: idRefSchema,
    idLokasiTujuan: idRefSchema,
    tanggalJadwal: tanggalSchema.nullish(),
    jenisSumber: z.string().trim().max(50).default("MANUAL"),
    entityIdSumber: z.string().trim().max(255).nullish(),
    status: z.enum(["DRAFT", "TERJADWAL", "MENUNGGU_STOK"]).default("TERJADWAL"),
  })
  .refine((v) => v.idLokasiSumber !== v.idLokasiTujuan, {
    message: "Lokasi sumber dan tujuan harus berbeda (INV-BR03).",
    path: ["idLokasiTujuan"],
  });
export type GerakanCreate = z.infer<typeof gerakanCreateSchema>;

/** Konfirmasi eksekusi gerakan — parsial boleh (SEBAGIAN), tuntas = SELESAI. */
export const gerakanKonfirmasiSchema = z.object({
  qtySelesai: qtySchema
    .positive("Qty selesai harus > 0.")
    .max(999_999_999, "Qty selesai melebihi qty diminta."),
  idInvLotSerial: idRefSchema.nullish(),
  nilaiPersatuan: moneySchema.nullish(),
});
export type GerakanKonfirmasi = z.infer<typeof gerakanKonfirmasiSchema>;

/** Batal gerakan — alasan wajib (STD-06, INV-BR05). */
export const gerakanBatalSchema = z.object({
  alasan: z.string().trim().min(3, "Alasan pembatalan wajib (min. 3 karakter).").max(300),
});
export type GerakanBatal = z.infer<typeof gerakanBatalSchema>;

/* ------------------------------------------------------------------ */
/* Penyesuaian stok (header + LINE, satu UoW)                          */
/* ------------------------------------------------------------------ */

export const penyesuaianItemSchema = z
  .object({
    idInvProduk: idRefSchema,
    idInvLotSerial: idRefSchema.nullish(),
    idInvLokasiStok: idRefSchema,
    idInvUnitUkur: idRefSchema,
    // Entry ber-kemasan (ddl/54, opsional) — qtyHitung yang dikirim WAJIB
    // sudah hasil konversi qtyKemasanHitung × isi kemasan (satuan terkecil);
    // server menghitung ulang dari master kemasan dan menolak bila tidak
    // cocok (400) — otoritas konversi di server, ledger bebas salah faktor.
    idInvKemasan: idRefSchema.nullish(),
    qtyKemasanHitung: qtySchema
      .min(0, "Qty kemasan hitung tidak boleh negatif.")
      .nullish(),
    qtySistem: qtySchema.min(0, "Qty sistem tidak boleh negatif."),
    qtyHitung: qtySchema.min(0, "Qty hitung tidak boleh negatif."),
    biayaSatuan: moneySchema.nullish(),
  })
  .refine((v) => v.idInvKemasan == null || v.qtyKemasanHitung != null, {
    message: "Qty kemasan hitung wajib bila kemasan dipilih.",
    path: ["qtyKemasanHitung"],
  })
  .transform((v) => ({ ...v, qtySelisih: hitungSelisih(v.qtySistem, v.qtyHitung) }));
export type PenyesuaianItem = z.output<typeof penyesuaianItemSchema>;

/** Create draft penyesuaian — header + items SATU transaksi. */
export const penyesuaianCreateSchema = z
  .object({
    jenis: z.enum(JENIS_PENYESUAIAN).default("PENYESUAIAN"),
    idInvGudang: idRefSchema,
    tanggalDokumen: tanggalSchema.nullish(),
    alasan: z.string().trim().max(300).nullish(),
    items: z.array(penyesuaianItemSchema).min(1, "Minimal satu baris penyesuaian."),
  })
  .refine(
    (v) => v.jenis !== "PENYESUAIAN" || (v.alasan != null && v.alasan.length >= 3),
    { message: "Alasan wajib untuk penyesuaian manual.", path: ["alasan"] },
  )
  .refine((v) => v.jenis !== "SCRAP" || (v.alasan != null && v.alasan.length >= 3), {
    message: "Alasan wajib untuk scrap.", path: ["alasan"],
  });
export type PenyesuaianCreate = z.infer<typeof penyesuaianCreateSchema>;

/** Update draft — items REPLACE penuh (snapshot nama produk dibentuk server). */
export const penyesuaianUpdateSchema = z.object({
  jenis: z.enum(JENIS_PENYESUAIAN).optional(),
  tanggalDokumen: tanggalSchema.nullish(),
  alasan: z.string().trim().max(300).nullish(),
  items: z.array(penyesuaianItemSchema).min(1).optional(),
  version: z.number().int().min(1),
});
export type PenyesuaianUpdate = z.infer<typeof penyesuaianUpdateSchema>;

/** Ajukan — MENUNGGU_PERSETUJUAN bila lewati ambang CFG-INV-08/09. */
export const penyesuaianAjukanSchema = z.object({
  version: z.number().int().min(1),
});
export type PenyesuaianAjukan = z.infer<typeof penyesuaianAjukanSchema>;

/** Keputusan Auditor — TOLAK wajib alasan (INV-BR04/BR05, SoD server-side). */
export const penyesuaianKeputusanSchema = z
  .object({
    keputusan: z.enum(["SETUJUI", "TOLAK"]),
    alasan: z.string().trim().max(300).nullish(),
  })
  .refine((v) => v.keputusan !== "TOLAK" || (v.alasan != null && v.alasan.length >= 3), {
    message: "Alasan wajib saat menolak.", path: ["alasan"],
  });
export type PenyesuaianKeputusan = z.infer<typeof penyesuaianKeputusanSchema>;

/** Batal draft/ajukan — alasan wajib. */
export const penyesuaianBatalSchema = z.object({
  alasan: z.string().trim().min(3, "Alasan pembatalan wajib.").max(300),
});
export type PenyesuaianBatal = z.infer<typeof penyesuaianBatalSchema>;

/* ------------------------------------------------------------------ */
/* Dokumen mutasi barang (patch 07) — header + list item, siap approval */
/* ------------------------------------------------------------------ */

/** Jenis dokumen mutasi — gerakan stok biasa (tanpa PENYESUAIAN/PRODUKSI/SCRAP). */
export const JENIS_MUTASI = ["PENERIMAAN", "PENGIRIMAN", "TRANSFER_INTERNAL"] as const;
export type JenisMutasi = (typeof JENIS_MUTASI)[number];

export const mutasiItemSchema = z.object({
  idInvProduk: idRefSchema,
  idInvLotSerial: idRefSchema.nullish(),
  idInvUnitUkur: idRefSchema,
  qtyDiminta: z
    .number({ message: "Qty wajib angka." })
    .int("Qty wajib bilangan bulat.")
    .positive("Qty harus > 0."),
});
export type MutasiItem = z.infer<typeof mutasiItemSchema>;

export const mutasiDokumenCreateSchema = z.object({
  jenis: z.enum(JENIS_MUTASI),
  // PATCH 08 — lokasi milik HEADER (pola DO): dari→ke berlaku utk semua item.
  idLokasiSumber: idRefSchema,
  idLokasiTujuan: idRefSchema,
  tanggalDokumen: tanggalSchema.nullish(),
  alasan: z.string().trim().max(300).nullish(),
  items: z
    .array(mutasiItemSchema)
    .min(1, "Minimal satu item mutasi.")
    .max(200, "Maksimal 200 item per dokumen."),
});
export type MutasiDokumenCreate = z.infer<typeof mutasiDokumenCreateSchema>;

/** Ubah draft — header parsial + items REPLACE (satu UoW). */
export const mutasiDokumenUpdateSchema = mutasiDokumenCreateSchema
  .partial()
  .extend({ version: z.number().int().min(1) });
export type MutasiDokumenUpdate = z.infer<typeof mutasiDokumenUpdateSchema>;

export const mutasiAjukanSchema = z.object({
  version: z.number().int().min(1),
});
export type MutasiAjukan = z.infer<typeof mutasiAjukanSchema>;

/** Keputusan approval mutasi — TOLAK wajib alasan (SoD server-side). */
export const mutasiKeputusanSchema = z
  .object({
    keputusan: z.enum(["SETUJUI", "TOLAK"]),
    alasan: z.string().trim().max(300).nullish(),
  })
  .refine((v) => v.keputusan !== "TOLAK" || (v.alasan != null && v.alasan.length >= 3), {
    message: "Alasan wajib saat menolak.", path: ["alasan"],
  });
export type MutasiKeputusan = z.infer<typeof mutasiKeputusanSchema>;

/** Batal draft/ajukan — alasan wajib. */
export const mutasiBatalSchema = z.object({
  alasan: z.string().trim().min(3, "Alasan pembatalan wajib.").max(300),
});
export type MutasiBatal = z.infer<typeof mutasiBatalSchema>;

/**
 * Generate mutasi penerimaan dari GR PUR (patch 59, arah TERIMA jalur aktif
 * GR→mutasi): pilih GR DITERIMA yang belum dimutasi → dokumen mutasi
 * PENERIMAAN (VENDOR→INTERNAL) dibentuk pull dari `pur_penerimaan` (1 GR =
 * 1 mutasi — partial unique `uq_inv_mutasi_gr_ref`). `idLokasiTujuan` kosong
 * = lokasi INTERNAL pertama yang terikat gudang GR (warisi gudang GR ?? PO);
 * lokasi sumber = lokasi VENDOR pertama (validasi service — INV-021/022).
 * Konversi satuan beli→dasar PUR-BR16 dieksekusi INV; baris GR TOLAK tidak
 * dimutasi (setara PUR-BR33).
 */
export const mutasiDariGrSchema = z.object({
  idPurPenerimaan: idRefSchema,
  // Kosong = warisi lokasi INTERNAL gudang GR (?? gudang PO).
  idLokasiTujuan: idRefSchema.nullish(),
});
export type MutasiDariGr = z.infer<typeof mutasiDariGrSchema>;

/* ------------------------------------------------------------------ */
/* Landed cost                                                         */
/* ------------------------------------------------------------------ */

export const landedCreateSchema = z
  .object({
    nomorPoRef: z.string().trim().min(1, "Nomor PO referensi wajib.").max(150),
    dasarAlokasi: z.enum(DASAR_ALOKASI).default("NILAI"),
    totalBiaya: moneySchema.positive("Total biaya harus > 0."),
    tanggalDokumen: tanggalSchema.nullish(),
    catatan: z.string().max(5000).nullish(),
  });
export type LandedCreate = z.infer<typeof landedCreateSchema>;

export const landedUpdateSchema = landedCreateSchema
  .partial()
  .extend({ version: z.number().int().min(1) });
export type LandedUpdate = z.infer<typeof landedUpdateSchema>;

/** Alokasikan ke gerakan penerimaan target (items = gerakan yang dinilai). */
export const landedAlokasiSchema = z.object({
  idInvGerakanStok: z
    .array(idRefSchema)
    .min(1, "Pilih minimal satu gerakan penerimaan target."),
  version: z.number().int().min(1),
});
export type LandedAlokasi = z.infer<typeof landedAlokasiSchema>;

export const landedBatalSchema = z.object({
  alasan: z.string().trim().min(3, "Alasan pembatalan wajib.").max(300),
});
export type LandedBatal = z.infer<typeof landedBatalSchema>;

/* ------------------------------------------------------------------ */
/* Query list (server-side pagination — STD-04)                        */
/* ------------------------------------------------------------------ */

/** Query umum daftar — `filter[key]=value` flat (Fastify). */
export const invListQuerySchema = z.object({
  page: qtySchema.min(1).default(1),
  limit: qtySchema.min(1).max(200).default(20),
  sort: z.string().regex(/^-?\w+$/).optional(),
  search: z.string().max(100).optional(),
  status: z.string().max(60).optional(),
  jenis: z.string().max(60).optional(),
  idGudang: idRefSchema.nullish(),
  idLokasi: idRefSchema.nullish(),
  idProduk: idRefSchema.nullish(),
});
export type InvListQuery = z.infer<typeof invListQuerySchema>;

/** Kartu stok / mutasi per produk-lokasi pada periode. */
export const kartuStokQuerySchema = z.object({
  idInvProduk: idRefSchema,
  idInvLokasiStok: idRefSchema.nullish(),
  tanggalDari: tanggalSchema,
  tanggalSampai: tanggalSchema,
});
export type KartuStokQuery = z.infer<typeof kartuStokQuerySchema>;

/** Cek ketersediaan ATP (M22) — maksimal 200 produk per query. */
export const atpQuerySchema = z.object({
  produkIds: z.array(idRefSchema).min(1).max(200),
});
export type AtpQuery = z.infer<typeof atpQuerySchema>;


/* ------------------------------------------------------------------ */
/* Patch 04 — kemasan, jenis operasi, jadwal hitung, query laporan     */
/* ------------------------------------------------------------------ */

export const kemasanCreateSchema = z.object({
  idInvProduk: idRefSchema,
  kode: z
    .string()
    .trim()
    .min(1, "Kode kemasan wajib.")
    .max(50)
    .regex(/^[A-Za-z0-9_.-]+$/, "Kode: huruf/angka/. _ -"),
  nama: z.string().trim().min(1, "Nama kemasan wajib.").max(100),
  barcode: z.string().trim().max(50).nullish(),
  idInvUnitUkur: idRefSchema,
  qtyIsi: qtySchema.positive("Qty isi kemasan harus > 0."),
  status: z.enum(STATUS_AKTIF).default("AKTIF"),
});
export type KemasanCreate = z.infer<typeof kemasanCreateSchema>;

export const kemasanUpdateSchema = kemasanCreateSchema
  .partial()
  .extend({ version: z.number().int().min(1) });
export type KemasanUpdate = z.infer<typeof kemasanUpdateSchema>;

const jenisOperasiBaseSchema = z.object({
  kode: z
    .string()
    .trim()
    .min(1, "Kode jenis operasi wajib.")
    .max(50)
    .regex(/^[A-Za-z0-9_.-]+$/, "Kode: huruf/angka/. _ -"),
  nama: z.string().trim().min(1, "Nama jenis operasi wajib.").max(100),
  jenisGerakan: z.enum(JENIS_GERAKAN),
  prefix: z.string().trim().min(1, "Prefix penomoran wajib.").max(20),
  jumlahLangkah: qtySchema.min(1, "Minimal 1 langkah.").max(3, "Maksimal 3 langkah.").default(1),
  namaLangkah1: z.string().trim().min(1).max(100).default("Input"),
  namaLangkah2: z.string().trim().max(100).nullish(),
  namaLangkah3: z.string().trim().max(100).nullish(),
  idLokasiSumberDefault: idRefSchema.nullish(),
  idLokasiTujuanDefault: idRefSchema.nullish(),
  status: z.enum(STATUS_AKTIF).default("AKTIF"),
});

export const jenisOperasiCreateSchema = jenisOperasiBaseSchema
  .refine((v) => v.jumlahLangkah < 2 || (v.namaLangkah2 != null && v.namaLangkah2.length > 0), {
    message: "Nama langkah 2 wajib bila jumlah langkah ≥ 2.",
    path: ["namaLangkah2"],
  })
  .refine((v) => v.jumlahLangkah < 3 || (v.namaLangkah3 != null && v.namaLangkah3.length > 0), {
    message: "Nama langkah 3 wajib bila jumlah langkah = 3.",
    path: ["namaLangkah3"],
  });
export type JenisOperasiCreate = z.infer<typeof jenisOperasiCreateSchema>;

export const jenisOperasiUpdateSchema = jenisOperasiBaseSchema
  .partial()
  .extend({ version: z.number().int().min(1) });
export type JenisOperasiUpdate = z.infer<typeof jenisOperasiUpdateSchema>;

export const jadwalHitungCreateSchema = z.object({
  kode: z
    .string()
    .trim()
    .min(1, "Kode jadwal wajib.")
    .max(50)
    .regex(/^[A-Za-z0-9_.-]+$/, "Kode: huruf/angka/. _ -"),
  nama: z.string().trim().min(1, "Nama jadwal wajib.").max(100),
  idInvGudang: idRefSchema,
  idInvLokasiStok: idRefSchema.nullish(),
  frekuensi: z.enum(FREKUENSI_HITUNG).default("BULANAN"),
  hariEksekusi: qtySchema.min(0, "Hari eksekusi 0 (Minggu) s.d. 28.").max(28).default(1),
  aktif: z.boolean().default(true),
});
export type JadwalHitungCreate = z.infer<typeof jadwalHitungCreateSchema>;

export const jadwalHitungUpdateSchema = jadwalHitungCreateSchema
  .partial()
  .extend({ version: z.number().int().min(1) });
export type JadwalHitungUpdate = z.infer<typeof jadwalHitungUpdateSchema>;

/** Query traceability — minimal satu filter id (produk atau lot). */
export const traceabilityQuerySchema = z
  .object({
    idInvProduk: idRefSchema.nullish(),
    idInvLotSerial: idRefSchema.nullish(),
    tanggalDari: tanggalSchema.nullish(),
    tanggalSampai: tanggalSchema.nullish(),
  })
  .refine((v) => v.idInvProduk != null || v.idInvLotSerial != null, {
    message: "Pilih minimal satu filter: produk atau lot.",
    path: ["idInvProduk"],
  });
export type TraceabilityQuery = z.infer<typeof traceabilityQuerySchema>;

/** Query KPI §2.3 — periode wajib (maks 1 tahun). */
export const kpiQuerySchema = z
  .object({
    tanggalDari: tanggalSchema,
    tanggalSampai: tanggalSchema,
  })
  .refine((v) => v.tanggalSampai > v.tanggalDari, {
    message: "Tanggal sampai harus setelah tanggal dari.",
    path: ["tanggalSampai"],
  });
export type KpiQuery = z.infer<typeof kpiQuerySchema>;


/** Query resolver/autocomplete barcode terpadu (D-37) — prefix 2..50 char. */
export const barcodeLookupQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(2, "Cari minimal 2 karakter.")
    .max(50),
  limit: qtySchema.min(1).max(20).default(8),
});
export type BarcodeLookupQuery = z.infer<typeof barcodeLookupQuerySchema>;

/* ------------------------------------------------------------------ */
/* Pengaturan CFG-INV (INV-BR06 — dependensi antar opsi)               */
/* ------------------------------------------------------------------ */

export const CFG_PELACAKAN_OPSI = ["NONAKTIF", "LOT_TERPILIH", "WAJIB_TERPILIH"] as const;
export const CFG_KEDALUWARSA_OPSI = ["NONAKTIF", "PERINGATAN", "BLOKIR"] as const;
export const CFG_LANGKAH_OPSI = ["1", "2", "3"] as const;
export const CFG_BACKORDER_OPSI = ["BACKORDER_OTOMATIS", "TANYA_OPERATOR", "TANPA_BACKORDER"] as const;
export const CFG_APPROVAL_OPSI = ["TANPA_APPROVAL", "DI_ATAS_AMBANG", "SEMUA"] as const;
export const CFG_REORDER_OPSI = ["MANUAL_HARIAN", "OTOMATIS"] as const;
export const CFG_ATP_OPSI = ["ON_HAND", "ATP_KETAT", "ATP_KETAT_BUFFER"] as const;

/** Nilai CFG-INV-01..13 — pertanyaan bisnis ditampilkan UI (lihat views). */
export const cfgInvValuesSchema = z
  .object({
    "CFG-INV-01": z.enum(CFG_PELACAKAN_OPSI),
    "CFG-INV-02": z.enum(CFG_KEDALUWARSA_OPSI),
    "CFG-INV-03": z.enum(CFG_LANGKAH_OPSI),
    "CFG-INV-04": z.enum(CFG_LANGKAH_OPSI),
    "CFG-INV-05": z.enum(CFG_BACKORDER_OPSI),
    "CFG-INV-06": z.enum(METODE_VALUASI),
    "CFG-INV-07": z.enum(SISTEM_VALUASI),
    "CFG-INV-08": z.enum(CFG_APPROVAL_OPSI),
    "CFG-INV-09": z.object({
      ambangQty: qtySchema.min(0).nullable(),
      ambangNilai: moneySchema.nullable(),
    }),
    "CFG-INV-10": z.enum(CFG_REORDER_OPSI),
    "CFG-INV-11": z.enum(DASAR_ALOKASI),
    "CFG-INV-12": qtySchema.min(0).max(365),
    "CFG-INV-13": z.enum(CFG_ATP_OPSI),
  })
  .superRefine((v, ctx) => {
    if (v["CFG-INV-02"] !== "NONAKTIF" && v["CFG-INV-01"] === "NONAKTIF") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CFG-INV-02"],
        message: "Kedaluwarsa (CFG-INV-02) hanya relevan bila pelacakan lot aktif (CFG-INV-01).",
      });
    }
    if (v["CFG-INV-08"] === "DI_ATAS_AMBANG" && v["CFG-INV-09"].ambangQty == null && v["CFG-INV-09"].ambangNilai == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CFG-INV-09"],
        message: "Ambang qty atau ambang nilai wajib diisi bila mode approval 'di atas ambang'.",
      });
    }
  });
export type CfgInvValues = z.infer<typeof cfgInvValuesSchema>;
export type CfgInvValuesInput = z.input<typeof cfgInvValuesSchema>;
