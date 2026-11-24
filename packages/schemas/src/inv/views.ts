/**
 * View respons modul INVENTORY — kunci CERMIN respons controller (guard G8).
 * Tipe TS frontend = `z.infer` dari skema di sini — BUKAN interface hand-made.
 *
 * Konvensi: `id` angka (bigint PG), waktu ISO 8601 string, numeric PG → number
 * (mapper server), nullable sesuai DDL.
 */
import { z } from "zod";

import { moneySchema } from "./schemas";
import {
  DASAR_ALOKASI,
  FREKUENSI_HITUNG,
  JENIS_GERAKAN,
  JENIS_LOKASI,
  JENIS_PENYESUAIAN,
  METODE_VALUASI,
  PELACAKAN,
  STATUS_AKTIF,
  STATUS_GERAKAN,
  STATUS_LOT_SERIAL,
  STATUS_MUTASI,
  STATUS_PENYESUAIAN,
  STATUS_LANDED,
  STATUS_RESERVASI,
  SISTEM_VALUASI,
  TIPE_ATRIBUT,
  TIPE_PRODUK,
} from "./tipe";

const iso = z.string();
const nullableIso = z.string().nullable();
const id = z.number().int();
const money = z.number().nullable();

/* ------------------------------------------------------------------ */
/* Master                                                              */
/* ------------------------------------------------------------------ */

export const kategoriProdukViewSchema = z.object({
  id,
  idKategoriInduk: id.nullable(),
  namaInduk: z.string().nullable(),
  nama: z.string(),
  metodeValuasi: z.enum(METODE_VALUASI),
  sistemValuasi: z.enum(SISTEM_VALUASI),
  kebijakanPelacakan: z.enum(PELACAKAN),
  kebijakanKedaluwarsa: z.boolean(),
  status: z.enum(STATUS_AKTIF),
  /** Punya mutasi gerakan? (dasar blokir ubah metode valuasi — INV-BR10) */
  punyaMutasi: z.boolean(),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type KategoriProdukView = z.infer<typeof kategoriProdukViewSchema>;

export const unitUkurViewSchema = z.object({
  id,
  kode: z.string(),
  nama: z.string(),
  kategoriUom: z.string(),
  status: z.enum(STATUS_AKTIF),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type UnitUkurView = z.infer<typeof unitUkurViewSchema>;

/** Konversi satuan (patch 05) — label unit dari join, bukan id mentah. */
export const unitKonversiViewSchema = z.object({
  id,
  idUnitDari: id,
  kodeUnitDari: z.string(),
  namaUnitDari: z.string(),
  idUnitKe: id,
  kodeUnitKe: z.string(),
  namaUnitKe: z.string(),
  faktor: z.number(),
  status: z.enum(STATUS_AKTIF),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type UnitKonversiView = z.infer<typeof unitKonversiViewSchema>;

/** Nilai atribut varian (ringkas — dipakai di produk & picker). */
export const nilaiAtributViewSchema = z.object({
  id,
  idInvAtribut: id,
  kodeAtribut: z.string(),
  namaAtribut: z.string(),
  nilai: z.string(),
  urutan: z.number().int(),
  status: z.enum(STATUS_AKTIF),
  version: z.number().int(),
});
export type NilaiAtributView = z.infer<typeof nilaiAtributViewSchema>;

export const atributViewSchema = z.object({
  id,
  kode: z.string(),
  nama: z.string(),
  tipeInput: z.enum(TIPE_ATRIBUT),
  status: z.enum(STATUS_AKTIF),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type AtributView = z.infer<typeof atributViewSchema>;

export const produkIndukViewSchema = z.object({
  id,
  kode: z.string(),
  nama: z.string(),
  deskripsi: z.string().nullable(),
  idInvKategoriProduk: id,
  namaKategori: z.string(),
  idInvUnitUkur: id,
  kodeUnit: z.string(),
  /** PATCH 06 — induk = produk penuh; harga jadi default pewarisan varian. */
  hargaJual: money,
  hargaBiaya: money,
  stokMinimum: z.number().int(),
  status: z.enum(STATUS_AKTIF),
  /** Jumlah varian hidup milik induk ini. */
  jumlahVarian: z.number().int(),
  /** Baris konfigurasi atribut induk (LINE). */
  atribut: z.array(
    z.object({
      idInvAtribut: id,
      kodeAtribut: z.string(),
      namaAtribut: z.string(),
      wajib: z.boolean(),
      urutan: z.number().int(),
    }),
  ),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type ProdukIndukView = z.infer<typeof produkIndukViewSchema>;

export const produkViewSchema = z.object({
  id,
  kodeProduk: z.string(),
  nama: z.string(),
  tipe: z.enum(TIPE_PRODUK),
  idInvKategoriProduk: id,
  namaKategori: z.string(),
  idInvUnitUkur: id,
  kodeUnit: z.string(),
  /** Varian: induk + kombinasi (NULL = produk sederhana). */
  idInvProdukInduk: id.nullable(),
  kodeInduk: z.string().nullable(),
  kunciKombinasi: z.string().nullable(),
  /** Pasangan nilai atribut varian (untuk tampilan katalog). */
  atribut: z.array(
    z.object({ kodeAtribut: z.string(), namaAtribut: z.string(), nilai: z.string() }),
  ),
  jejakStok: z.boolean(),
  barcode: z.string().nullable(),
  hargaJual: money,
  hargaBiaya: money,
  stokMinimum: z.number().int(),
  stokMaksimum: z.number().int().nullable(),
  reorderAktif: z.boolean(),
  /** Template induk varian — baris ini jadi induk pengelompok varian (D-17). */
  adalahIndukVarian: z.boolean(),
  beratGram: z.number().int().nullable(),
  volumeCm3: z.number().int().nullable(),
  keterangan: z.string().nullable(),
  status: z.enum(STATUS_AKTIF),
  /** Saldo on-hand agregat semua lokasi (dari inv_saldo_stok). */
  saldoOnHand: z.number().int(),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type ProdukView = z.infer<typeof produkViewSchema>;

/** Lookup ringkas untuk picker dokumen (M36 — modul lain juga memakai). */
export const produkLookupViewSchema = z.object({
  id,
  kodeProduk: z.string(),
  nama: z.string(),
  tipe: z.enum(TIPE_PRODUK),
  /** Varian: induk pemiliknya (NULL = produk sederhana) — D-23 katalog per induk. */
  idInvProdukInduk: id.nullable(),
  idInvUnitUkur: z.number().int(),
  kodeUnit: z.string(),
  hargaJual: money,
  saldoOnHand: z.number().int(),
});
export type ProdukLookupView = z.infer<typeof produkLookupViewSchema>;

/** Rantai wilayah CORE hasil join kelurahan→kecamatan→kota→provinsi
 * (ddl/48 — null bila gudang belum punya referensi wilayah). */
export const gudangWilayahViewSchema = z.object({
  idKelurahan: id,
  idKecamatan: id,
  idKota: id,
  idProvinsi: id,
  kelurahanNama: z.string(),
  kecamatanNama: z.string(),
  kotaNama: z.string(),
  provinsiNama: z.string(),
  kodePos: z.string().nullable(),
});
export type GudangWilayahView = z.infer<typeof gudangWilayahViewSchema>;

export const gudangViewSchema = z.object({
  id,
  kode: z.string(),
  nama: z.string(),
  kodeSatuan: z.string().nullable(),
  alamat: z.string().nullable(),
  idCoreKelurahan: id.nullable(),
  wilayah: gudangWilayahViewSchema.nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  status: z.enum(STATUS_AKTIF),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type GudangView = z.infer<typeof gudangViewSchema>;

export const lokasiStokViewSchema = z.object({
  id,
  kode: z.string(),
  nama: z.string(),
  jenis: z.enum(JENIS_LOKASI),
  idInvGudang: id.nullable(),
  namaGudang: z.string().nullable(),
  idLokasiInduk: id.nullable(),
  namaInduk: z.string().nullable(),
  status: z.enum(STATUS_AKTIF),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type LokasiStokView = z.infer<typeof lokasiStokViewSchema>;

export const lotSerialViewSchema = z.object({
  id,
  idInvProduk: id,
  kodeProduk: z.string(),
  namaProduk: z.string(),
  kode: z.string(),
  barcode: z.string().nullable(),
  tanggalProdiksi: nullableIso,
  tanggalKedaluwarsa: nullableIso,
  status: z.enum(STATUS_LOT_SERIAL),
  /** Saldo lot ini (dari inv_saldo_stok). */
  saldoOnHand: z.number().int(),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type LotSerialView = z.infer<typeof lotSerialViewSchema>;

/* ------------------------------------------------------------------ */
/* Operasi — gerakan, penyesuaian, landed                              */
/* ------------------------------------------------------------------ */

export const gerakanStokViewSchema = z.object({
  id,
  nomorDokumen: z.string(),
  jenis: z.enum(JENIS_GERAKAN),
  status: z.enum(STATUS_GERAKAN),
  /** Tahap eksekusi multi-langkah (D-25) — 1..totalLangkah (≤3). */
  langkah: z.number().int(),
  totalLangkah: z.number().int(),
  /** Status reservasi stok (D-29) — data dari backend, bukan state sesi-lokal. */
  reservasi: z.enum(STATUS_RESERVASI),
  idInvProduk: id,
  kodeProduk: z.string(),
  namaProduk: z.string(),
  idInvLotSerial: id.nullable(),
  kodeLot: z.string().nullable(),
  idInvUnitUkur: id,
  kodeUnit: z.string(),
  qtyDiminta: z.number().int(),
  qtySelesai: z.number().int(),
  idLokasiSumber: id,
  kodeLokasiSumber: z.string(),
  namaLokasiSumber: z.string(),
  idLokasiTujuan: id,
  kodeLokasiTujuan: z.string(),
  namaLokasiTujuan: z.string(),
  nilaiPersatuan: money,
  tanggalJadwal: iso,
  tanggalSelesai: nullableIso,
  jenisSumber: z.string(),
  entityIdSumber: z.string().nullable(),
  alasan: z.string().nullable(),
  /** Konteks penyesuaian (baris ADJ via entityIdSumber → header+item):
   *  jenis dokumen penyesuaian (PENYESUAIAN/CYCLE_COUNT/SCRAP) + qty
   *  sistem vs hitung (hasil opname) + selisih signed (hitung − sistem).
   *  NULL untuk gerakan non-ADJ. */
  jenisPenyesuaian: z.enum(JENIS_PENYESUAIAN).nullable(),
  qtySistem: z.number().int().nullable(),
  qtyHitung: z.number().int().nullable(),
  qtySelisih: z.number().int().nullable(),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type GerakanStokView = z.infer<typeof gerakanStokViewSchema>;

export const penyesuaianItemViewSchema = z.object({
  id,
  idInvProduk: id,
  kodeProduk: z.string(),
  namaProduk: z.string(),
  idInvLotSerial: id.nullable(),
  kodeLot: z.string().nullable(),
  idInvLokasiStok: id,
  kodeLokasi: z.string(),
  idInvUnitUkur: id,
  kodeUnit: z.string(),
  // Entry ber-kemasan (ddl/54) — NULL = entry satuan biasa; snapshot isi
  // dibawa agar tampilan histori tetap benar meski master kemasan berubah.
  idInvKemasan: id.nullable(),
  kodeKemasan: z.string().nullable(),
  isiPerKemasan: z.number().int().nullable(),
  qtySistem: z.number().int(),
  qtyHitung: z.number().int(),
  qtySelisih: z.number().int(),
  biayaSatuan: money,
  nilaiSelisih: z.number(),
});
export type PenyesuaianItemView = z.infer<typeof penyesuaianItemViewSchema>;

export const penyesuaianViewSchema = z.object({
  id,
  /** PK tersamar pk-cipher (pola pemasok PUR) — kunci URL halaman form
   *  ubah; endpoint GET menerima token ATAU numeric id. Ditempel service
   *  (beriToken) — mapper repo murni tidak membawa cipher. */
  token: z.string().optional(),
  kode: z.string(),
  jenis: z.enum(JENIS_PENYESUAIAN),
  status: z.enum(STATUS_PENYESUAIAN),
  idInvGudang: id,
  kodeGudang: z.string(),
  namaGudang: z.string(),
  tanggalDokumen: iso,
  namaPenyusun: z.string().nullable(),
  namaPenyetuju: z.string().nullable(),
  alasan: z.string().nullable(),
  /** Alasan tolak/keputusan (jejak keputusan). */
  alasanKeputusan: z.string().nullable(),
  items: z.array(penyesuaianItemViewSchema),
  /** Total dampak nilai = Σ (selisih × biaya satuan). */
  totalNilaiSelisih: z.number(),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type PenyesuaianView = z.infer<typeof penyesuaianViewSchema>;

/** Item dokumen mutasi (patch 07) — label manusiawi dari join. */
export const mutasiItemViewSchema = z.object({
  id,
  idInvMutasiDokumen: id,
  idInvProduk: id,
  kodeProduk: z.string(),
  namaProduk: z.string(),
  idInvLotSerial: id.nullable(),
  kodeLot: z.string().nullable(),
  idInvUnitUkur: id,
  kodeUnit: z.string(),
  qtyDiminta: z.number().int(),
  /** Patch 59 — harga PO net per satuan dasar (bila item dari GR PUR); NULL = manual. */
  hargaSatuanPo: moneySchema.nullable(),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type MutasiItemView = z.infer<typeof mutasiItemViewSchema>;

/** Dokumen mutasi barang (patch 07) — header + items, siap approval. */
export const mutasiDokumenViewSchema = z.object({
  id,
  /** PK tersamar pk-cipher (pola pemasok PUR) — kunci URL halaman form
   *  ubah; endpoint GET menerima token ATAU numeric id. Ditempel service
   *  (beriToken) — mapper repo murni tidak membawa cipher. */
  token: z.string().optional(),
  kode: z.string(),
  jenis: z.enum(JENIS_GERAKAN),
  status: z.enum(STATUS_MUTASI),
  /** PATCH 08 — lokasi milik header (pola DO). */
  idLokasiSumber: id,
  namaLokasiSumber: z.string(),
  idLokasiTujuan: id,
  namaLokasiTujuan: z.string(),
  tanggalDokumen: iso,
  namaPenyusun: z.string().nullable(),
  namaPenyetuju: z.string().nullable(),
  alasan: z.string().nullable(),
  items: z.array(mutasiItemViewSchema),
  /** Jumlah baris gerakan yang sudah diposting dari dokumen ini. */
  jumlahGerakanDiposting: z.number().int(),
  /** Patch 59 — GR PUR sumber (bila mutasi di-generate dari GR); NULL = manual. */
  idPurPenerimaan: z.number().int().nullable(),
  nomorGr: z.string().nullable(),
  nomorPo: z.string().nullable(),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type MutasiDokumenView = z.infer<typeof mutasiDokumenViewSchema>;

/**
 * Baris daftar GR PUR eligible untuk generate mutasi penerimaan (patch 59,
 * arah TERIMA jalur aktif GR→mutasi): GR status DITERIMA, belum punya mutasi
 * hidup (uq_inv_mutasi_gr_ref), dan punya minimal 1 baris non-TOLAK.
 * totalQty/jumlahBaris hanya baris non-TOLAK (baris TOLAK tidak dimutasi —
 * setara PUR-BR33).
 */
export const grEligibleViewSchema = z.object({
  idPurPenerimaan: z.number().int(),
  nomorGr: z.string(),
  nomorPo: z.string(),
  namaPemasok: z.string(),
  /** Kode gudang terima (NULL = warisi gudang PO saat create GR). */
  kodeGudang: z.string().nullable(),
  tanggalTerima: nullableIso,
  totalQty: z.number().int(),
  jumlahBaris: z.number().int(),
});
export type GrEligibleView = z.infer<typeof grEligibleViewSchema>;

export const landedItemViewSchema = z.object({
  id,
  idInvGerakanStok: id,
  nomorGerakan: z.string(),
  kodeProduk: z.string(),
  namaProduk: z.string(),
  bobot: z.number(),
  nilaiAlokasi: z.number(),
});
export type LandedItemView = z.infer<typeof landedItemViewSchema>;

export const landedViewSchema = z.object({
  id,
  kode: z.string(),
  nomorPoRef: z.string(),
  dasarAlokasi: z.enum(DASAR_ALOKASI),
  totalBiaya: z.number(),
  tanggalDokumen: iso,
  status: z.enum(STATUS_LANDED),
  catatan: z.string().nullable(),
  items: z.array(landedItemViewSchema),
  /** Terdistribusi = Σ nilai_alokasi items (harus = totalBiaya saat DIALOKASIKAN). */
  totalAlokasi: z.number(),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type LandedView = z.infer<typeof landedViewSchema>;

/* ------------------------------------------------------------------ */
/* Read model — saldo, ATP, laporan, dashboard                         */
/* ------------------------------------------------------------------ */

export const saldoStokViewSchema = z.object({
  id,
  idInvLokasiStok: id,
  kodeLokasi: z.string(),
  namaLokasi: z.string(),
  kodeGudang: z.string().nullable(),
  idInvProduk: id,
  kodeProduk: z.string(),
  namaProduk: z.string(),
  idInvLotSerial: id.nullable(),
  kodeLot: z.string().nullable(),
  tanggalKedaluwarsa: nullableIso,
  qtyOnHand: z.number().int(),
  qtyDipesan: z.number().int(),
  qtyTersedia: z.number().int(),
  nilaiPersediaan: z.number(),
  updatedAt: iso,
});
export type SaldoStokView = z.infer<typeof saldoStokViewSchema>;

/** Jawaban ATP (M22/M23) — tidak pernah melebihi fisik − terjadwal (INV-BR14). */
export const atpItemViewSchema = z.object({
  idInvProduk: id,
  kodeProduk: z.string(),
  namaProduk: z.string(),
  qtyOnHand: z.number().int(),
  qtyDipesan: z.number().int(),
  qtyTersedia: z.number().int(),
  /** Produk tanpa jejak stok (jasa) → selalu tersedia sesuai konfigurasi katalog. */
  selaluTersedia: z.boolean(),
});
export type AtpItemView = z.infer<typeof atpItemViewSchema>;

/** Satu baris kartu stok (mutasi). */
export const kartuStokRowViewSchema = z.object({
  tanggal: iso,
  nomorDokumen: z.string(),
  jenis: z.enum(JENIS_GERAKAN),
  kodeLot: z.string().nullable(),
  qtyMasuk: z.number().int(),
  qtyKeluar: z.number().int(),
  nilai: z.number(),
  /** Saldo berjalan sejak awal periode (server menghitung). */
  saldoBerjalan: z.number().int(),
});
export type KartuStokRowView = z.infer<typeof kartuStokRowViewSchema>;

/** Lot mendekati/lewat kedaluwarsa (CFG-INV-12). */
export const expiringRowViewSchema = z.object({
  idInvLotSerial: id,
  kodeLot: z.string(),
  idInvProduk: id,
  kodeProduk: z.string(),
  namaProduk: z.string(),
  tanggalKedaluwarsa: iso,
  status: z.enum(STATUS_LOT_SERIAL),
  qtyOnHand: z.number().int(),
  nilaiPersediaan: z.number(),
  /** Hari tersisa sampai kedaluwarsa (negatif = lewat). */
  hariTersisa: z.number().int(),
});
export type ExpiringRowView = z.infer<typeof expiringRowViewSchema>;

/** Nilai persediaan per kategori/gudang (F14). */
export const nilaiPersediaanRowViewSchema = z.object({
  kelompok: z.string(),
  jenisKelompok: z.enum(["KATEGORI", "GUDANG"]),
  jumlahSku: z.number().int(),
  totalQty: z.number().int(),
  totalNilai: z.number(),
});
export type NilaiPersediaanRowView = z.infer<typeof nilaiPersediaanRowViewSchema>;

/** Backlog picking — gerakan terbuka per jenis (F14). */
export const backlogRowViewSchema = z.object({
  jenis: z.enum(JENIS_GERAKAN),
  status: z.enum(STATUS_GERAKAN),
  jumlah: z.number().int(),
  totalQty: z.number().int(),
});
export type BacklogRowView = z.infer<typeof backlogRowViewSchema>;

/** Daftar reorder (F09 — M27 manual/otomatis). */
export const reorderRowViewSchema = z.object({
  idInvProduk: id,
  kodeProduk: z.string(),
  namaProduk: z.string(),
  stokMinimum: z.number().int(),
  stokMaksimum: z.number().int().nullable(),
  saldoEfektif: z.number().int(),
  qtySaran: z.number().int(),
  namaGudang: z.string().nullable(),
  reorderAktif: z.boolean(),
});
export type ReorderRowView = z.infer<typeof reorderRowViewSchema>;

/** Ringkasan dashboard (F14 — angka KPI bisa dijelaskan dari seed). */
export const dashboardRingkasanViewSchema = z.object({
  totalSku: z.number().int(),
  skuAktif: z.number().int(),
  skuDiBawahMin: z.number().int(),
  totalNilaiPersediaan: z.number(),
  gerakanHariIni: z.number().int(),
  gerakanTerbuka: z.number().int(),
  penyesuaianMenungguApproval: z.number().int(),
  lotKedaluwarsa: z.number().int(),
  reorderTertunda: z.number().int(),
});
export type DashboardRingkasanView = z.infer<typeof dashboardRingkasanViewSchema>;

/** Tren gerakan harian (dashboard chart) — qty + nilai arus masuk/keluar. */
export const dashboardTrenRowViewSchema = z.object({
  tanggal: z.string(),
  masuk: z.number().int(),
  keluar: z.number().int(),
  /** Nilai arus hari itu (Σ nilai_persatuan × qty_selesai) — 0 bila tanpa nilai. */
  nilaiMasuk: z.number(),
  nilaiKeluar: z.number(),
});
export type DashboardTrenRowView = z.infer<typeof dashboardTrenRowViewSchema>;


/* ------------------------------------------------------------------ */
/* Patch 04 — kemasan, jenis operasi, jadwal hitung, KPI, traceability */
/* ------------------------------------------------------------------ */

export const kemasanViewSchema = z.object({
  id,
  idInvProduk: id,
  kodeProduk: z.string(),
  namaProduk: z.string(),
  kode: z.string(),
  nama: z.string(),
  barcode: z.string().nullable(),
  idInvUnitUkur: id,
  kodeUnit: z.string(),
  qtyIsi: z.number().int(),
  status: z.enum(STATUS_AKTIF),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type KemasanView = z.infer<typeof kemasanViewSchema>;

export const jenisOperasiViewSchema = z.object({
  id,
  kode: z.string(),
  nama: z.string(),
  jenisGerakan: z.enum(JENIS_GERAKAN),
  prefix: z.string(),
  jumlahLangkah: z.number().int(),
  namaLangkah: z.array(z.string()),
  idLokasiSumberDefault: id.nullable(),
  kodeLokasiSumberDefault: z.string().nullable(),
  idLokasiTujuanDefault: id.nullable(),
  kodeLokasiTujuanDefault: z.string().nullable(),
  status: z.enum(STATUS_AKTIF),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type JenisOperasiView = z.infer<typeof jenisOperasiViewSchema>;

export const jadwalHitungViewSchema = z.object({
  id,
  kode: z.string(),
  nama: z.string(),
  idInvGudang: id,
  kodeGudang: z.string(),
  idInvLokasiStok: id.nullable(),
  kodeLokasi: z.string().nullable(),
  frekuensi: z.enum(FREKUENSI_HITUNG),
  hariEksekusi: z.number().int(),
  aktif: z.boolean(),
  terakhirDibuatPada: nullableIso,
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type JadwalHitungView = z.infer<typeof jadwalHitungViewSchema>;

/** Baris KPI §2.3 — nilai dijelaskan dari data (penyebut ≠ 0). */
export const kpiRowViewSchema = z.object({
  kpi: z.enum([
    "AKURASI_STOK",
    "KETEPATAN_PENERIMAAN",
    "KETEPATAN_PENGIRIMAN",
    "PENYESUAIAN_TAK_TERJELASKAN",
  ]),
  label: z.string(),
  nilai: z.number(),
  satuan: z.enum(["PERSEN", "NILAI"]),
  target: z.string(),
  jumlah: z.number(),
  penyebut: z.number(),
});
export type KpiRowView = z.infer<typeof kpiRowViewSchema>;

/** Satu baris jejak produk (traceability) — naik-turun dari gerakan. */
export const traceabilityRowViewSchema = z.object({
  arah: z.enum(["MASUK", "KELUAR"]),
  nomorDokumen: z.string(),
  jenis: z.enum(JENIS_GERAKAN),
  tanggal: iso,
  kodeLot: z.string().nullable(),
  qty: z.number().int(),
  nilaiPersatuan: money,
  kodeLokasiLawan: z.string(),
  namaLokasiLawan: z.string(),
  jenisSumber: z.string(),
  entityIdSumber: z.string().nullable(),
});
export type TraceabilityRowView = z.infer<typeof traceabilityRowViewSchema>;

/** Agregat picking per nomor_dokumen + tahapan eksekusi (A-02/D-25). */
export const pickingLangkahViewSchema = z.object({
  nomorDokumen: z.string(),
  kodeJenisOperasi: z.string().nullable(),
  namaJenisOperasi: z.string().nullable(),
  jenis: z.enum(JENIS_GERAKAN),
  langkah: z.number().int(),
  totalLangkah: z.number().int(),
  namaLangkahAktif: z.string(),
  /** Label langkah berikutnya (null = sudah langkah akhir → tombol maju mati). */
  namaLangkahBerikut: z.string().nullable(),
  statusAgregat: z.enum(STATUS_GERAKAN),
  jumlahBaris: z.number().int(),
  qtyDiminta: z.number().int(),
  qtySelesai: z.number().int(),
  tanggalJadwal: iso,
  reservasi: z.enum(STATUS_RESERVASI),
});
export type PickingLangkahView = z.infer<typeof pickingLangkahViewSchema>;

/** Lapisan biaya FIFO (patch 04 — D-27). */
export const lapisanBiayaViewSchema = z.object({
  id,
  idInvProduk: id,
  kodeProduk: z.string(),
  kodeLot: z.string().nullable(),
  nomorDokumenMasuk: z.string(),
  tanggalMasuk: iso,
  qtyMasuk: z.number().int(),
  qtyTerpakai: z.number().int(),
  qtySisa: z.number().int(),
  biayaPersatuan: z.number(),
});
export type LapisanBiayaView = z.infer<typeof lapisanBiayaViewSchema>;

/* ------------------------------------------------------------------ */
/* Pengaturan CFG-INV                                                  */
/* ------------------------------------------------------------------ */

/** Satu parameter CFG untuk UI pengaturan (pertanyaan bisnis + nilai). */
export const cfgInvParamViewSchema = z.object({
  paramKey: z.string(),
  pertanyaan: z.string(),
  /** Nilai efektif — bentuk bebas (string enum / angka / object ambang). */
  nilai: z.unknown(),
  /** Opsi pilihan bila parameter bertipe pilihan. */
  opsi: z.array(z.object({ nilai: z.string(), label: z.string() })).nullable(),
  valueType: z.enum(["string", "number", "boolean", "json"]),
  version: z.number().int(),
  updatedAt: iso,
});
export type CfgInvParamView = z.infer<typeof cfgInvParamViewSchema>;

export const cfgInvViewSchema = z.object({
  params: z.array(cfgInvParamViewSchema),
});
export type CfgInvView = z.infer<typeof cfgInvViewSchema>;


/** Hasil resolver barcode terpadu (D-37) — sumber: PRODUK / KEMASAN / LOT. */
export const barcodeResolveViewSchema = z.object({
  sumber: z.enum(["PRODUK", "KEMASAN", "LOT"]),
  barcode: z.string(),
  /** Label tampil autocomplete — mis. "BRG-0001 · Air Mineral (Lot LOT/AM/2510)". */
  label: z.string(),
  produk: produkLookupViewSchema,
  /** Terisi bila sumber LOT. */
  lot: z
    .object({
      id,
      kode: z.string(),
      status: z.enum(STATUS_LOT_SERIAL),
      saldoOnHand: z.number().int(),
    })
    .nullable(),
  /** Terisi bila sumber KEMASAN — unit isi = unit dasar produk. */
  kemasan: z
    .object({
      id,
      kode: z.string(),
      nama: z.string(),
      /** 1 kemasan = qtyIsi unit dasar produk. */
      qtyIsi: z.number().int(),
      idInvUnitUkur: z.number().int(),
      kodeUnit: z.string(),
    })
    .nullable(),
});
export type BarcodeResolveView = z.infer<typeof barcodeResolveViewSchema>;

/** Hasil recompute saldo (opsi operasi). */
export const saldoRecomputeViewSchema = z.object({
  barisDibangun: z.number().int(),
  durasiMs: z.number().int(),
});
export type SaldoRecomputeView = z.infer<typeof saldoRecomputeViewSchema>;
