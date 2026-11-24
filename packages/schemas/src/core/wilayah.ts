/**
 * Referensi wilayah Indonesia (CORE — master lintas modul) — SATU sumber
 * validasi FE & BE (guard G4/G5/G8).
 *
 * Sumber: ddl/42-core-wilayah.sql (4 tabel MASTER core_provinsi/core_kota/
 * core_kecamatan/core_kelurahan + kode_pos; FK RESTRICT berjenjang; Kepmendagri
 * 300.2.2-2L38/2025 + kode pos Pos Indonesia) + kartu
 * docs/arsitektur-database-core-wilayah.md. Konsumen: ECOM (alamat member),
 * SHP (payload ongkir M55 — granularitas kecamatan + kode pos).
 *
 * Lookup baca (view) + DTO tulis admin (Buat/Ubah/Hapus per level — endpoint
 * mutasi /system/wilayah di folder wilayah_admin, SET system.wilayah_admin).
 * View kunci CERMIN respons controller lookup /system/wilayah.
 */
import { z } from "zod";

/** Jenis kabupaten/kota — cermin ck_core_kota_jenis (ddl/42). */
export const JENIS_KOTA = ["KOTA", "KABUPATEN"] as const;
export type JenisKota = (typeof JENIS_KOTA)[number];
export const LABEL_JENIS_KOTA: Record<JenisKota, string> = {
  KOTA: "Kota",
  KABUPATEN: "Kabupaten",
};

// ---------------------------------------------------------------------------
// VIEW — lookup berjenjang (cascading picker alamat member & payload ongkir)
// ---------------------------------------------------------------------------

export const wilayahProvinsiViewSchema = z.object({
  id: z.number().int(),
  kode: z.string(),
  nama: z.string(),
  /** Optimistic locking mutasi admin (STD-07). */
  version: z.number().int(),
});
export type WilayahProvinsiView = z.infer<typeof wilayahProvinsiViewSchema>;

export const wilayahKotaViewSchema = z.object({
  id: z.number().int(),
  kode: z.string(),
  nama: z.string(),
  jenis: z.enum(JENIS_KOTA),
  idCoreProvinsi: z.number().int(),
  provinsiNama: z.string(),
  /** Optimistic locking mutasi admin (STD-07). */
  version: z.number().int(),
});
export type WilayahKotaView = z.infer<typeof wilayahKotaViewSchema>;

export const wilayahKecamatanViewSchema = z.object({
  id: z.number().int(),
  kode: z.string(),
  nama: z.string(),
  idCoreKota: z.number().int(),
  kotaNama: z.string(),
  /** Optimistic locking mutasi admin (STD-07). */
  version: z.number().int(),
});
export type WilayahKecamatanView = z.infer<typeof wilayahKecamatanViewSchema>;

export const wilayahKelurahanViewSchema = z.object({
  id: z.number().int(),
  kode: z.string(),
  nama: z.string(),
  /** 5 digit; NULL = belum tercantum di sumber resmi (±0,29% desa pemekaran). */
  kodePos: z.string().nullable(),
  idCoreKecamatan: z.number().int(),
  kecamatanNama: z.string(),
  /** Optimistic locking mutasi admin (STD-07). */
  version: z.number().int(),
});
export type WilayahKelurahanView = z.infer<typeof wilayahKelurahanViewSchema>;

/** Rantai lengkap satu wilayah — bahan alamat member & payload ongkir:
 * `asal/tujuan` kalkulasi SHP (M55) memakai `kodePos` + nama berjenjang. */
export const wilayahKelurahanLengkapViewSchema = wilayahKelurahanViewSchema.extend({
  kodeKecamatan: z.string(),
  kodeKota: z.string(),
  kodeProvinsi: z.string(),
  kotaNama: z.string(),
  provinsiNama: z.string(),
});
export type WilayahKelurahanLengkapView = z.infer<typeof wilayahKelurahanLengkapViewSchema>;

// ---------------------------------------------------------------------------
// REGISTRI ERROR WLY — kode error modul wilayah (problem+json `code`)
// ---------------------------------------------------------------------------

/** Kode error berkode modul wilayah (konvensi §6 — dipakai service admin). */
export const KODE_ERROR_WLY = {
  /** Param/body/query tidak sah — termasuk prefix kode anak ≠ kode induk (422). */
  PARAM_TIDAK_SAH: "WLY-001",
  /** Optimistic locking — `version` kirim ≠ version server (409). */
  VERSI_BENTROK: "WLY-002",
  /** Masih dipakai child — soft delete ditolak (409). */
  TERPAKAI: "WLY-003",
  /** Kode wilayah hidup (deleted_at NULL) sudah dipakai baris lain (409). */
  KODE_DUPLIKAT: "WLY-004",
  /** Baris/induk tidak ditemukan atau sudah ter-soft-delete (404). */
  TIDAK_DITEMUKAN: "WLY-005",
} as const;
export type KodeErrorWly = (typeof KODE_ERROR_WLY)[keyof typeof KODE_ERROR_WLY];

// ---------------------------------------------------------------------------
// WRITE — DTO tulis referensi wilayah (admin; endpoint /system/wilayah POST/
// PATCH/DELETE di folder wilayah_admin — SET RBAC system.wilayah_admin,
// terpisah dari lookup baca SET system.wilayah). Prefix kode anak = kode
// induk TIDAK dicek di sini (tanpa superRefine lintas-parent) — guard
// parent ada + prefix dijalankan SERVICE (butuh baca DB).
// ---------------------------------------------------------------------------

/** Buat provinsi — kode Kemendagri 2 digit (leading zero terjaga). */
export const wilayahProvinsiBuatSchema = z.object({
  kode: z.string().trim().regex(/^\d{2}$/, "Kode provinsi 2 digit."),
  nama: z
    .string()
    .min(1, "Nama provinsi wajib diisi.")
    .max(100, "Nama provinsi maksimal 100 karakter."),
});
export type WilayahProvinsiBuat = z.infer<typeof wilayahProvinsiBuatSchema>;

/** Buat kota/kabupaten — kode 4 digit (2 prov + 2 kab); jenis cermin CHECK ddl/42. */
export const wilayahKotaBuatSchema = z.object({
  kode: z.string().trim().regex(/^\d{4}$/, "Kode kota/kabupaten 4 digit."),
  nama: z
    .string()
    .min(1, "Nama kota/kabupaten wajib diisi.")
    .max(100, "Nama kota/kabupaten maksimal 100 karakter."),
  jenis: z.enum(JENIS_KOTA, { message: "Jenis hanya KOTA atau KABUPATEN." }),
  idCoreProvinsi: z
    .number()
    .int()
    .min(1, "Provinsi induk wajib — id numerik >= 1."),
});
export type WilayahKotaBuat = z.infer<typeof wilayahKotaBuatSchema>;

/** Buat kecamatan — kode 6 digit (4 kota + 2 kec). */
export const wilayahKecamatanBuatSchema = z.object({
  kode: z.string().trim().regex(/^\d{6}$/, "Kode kecamatan 6 digit."),
  nama: z
    .string()
    .min(1, "Nama kecamatan wajib diisi.")
    .max(100, "Nama kecamatan maksimal 100 karakter."),
  idCoreKota: z.number().int().min(1, "Kota induk wajib — id numerik >= 1."),
});
export type WilayahKecamatanBuat = z.infer<typeof wilayahKecamatanBuatSchema>;

/** Buat kelurahan/desa — kode 10 digit; kode pos 5 digit (null = belum
 * tercantum; "" dianggap tidak dikirim). */
export const wilayahKelurahanBuatSchema = z.object({
  kode: z.string().trim().regex(/^\d{10}$/, "Kode kelurahan/desa 10 digit."),
  nama: z
    .string()
    .min(1, "Nama kelurahan/desa wajib diisi.")
    .max(100, "Nama kelurahan/desa maksimal 100 karakter."),
  kodePos: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().regex(/^\d{5}$/, "Kode pos 5 digit.").nullish(),
  ),
  idCoreKecamatan: z
    .number()
    .int()
    .min(1, "Kecamatan induk wajib — id numerik >= 1."),
});
export type WilayahKelurahanBuat = z.infer<typeof wilayahKelurahanBuatSchema>;

/** Ubah (PATCH) — semua field opsional KECALI `version` (optimistic locking);
 * `kodePos: null` berarti menghapus kode pos, `""`/absen = tidak berubah. */
export const wilayahProvinsiUbahSchema = wilayahProvinsiBuatSchema
  .partial()
  .extend({
    version: z.number().int().min(1, "Version wajib untuk optimistic locking."),
  });
export type WilayahProvinsiUbah = z.infer<typeof wilayahProvinsiUbahSchema>;

export const wilayahKotaUbahSchema = wilayahKotaBuatSchema.partial().extend({
  version: z.number().int().min(1, "Version wajib untuk optimistic locking."),
});
export type WilayahKotaUbah = z.infer<typeof wilayahKotaUbahSchema>;

export const wilayahKecamatanUbahSchema = wilayahKecamatanBuatSchema
  .partial()
  .extend({
    version: z.number().int().min(1, "Version wajib untuk optimistic locking."),
  });
export type WilayahKecamatanUbah = z.infer<typeof wilayahKecamatanUbahSchema>;

export const wilayahKelurahanUbahSchema = wilayahKelurahanBuatSchema
  .partial()
  .extend({
    version: z.number().int().min(1, "Version wajib untuk optimistic locking."),
  });
export type WilayahKelurahanUbah = z.infer<typeof wilayahKelurahanUbahSchema>;

/** Hapus lunak (DELETE) — body cukup `version` (optimistic locking). */
export const wilayahProvinsiHapusSchema = z.object({
  version: z.number().int().min(1, "Version wajib."),
});
export type WilayahProvinsiHapus = z.infer<typeof wilayahProvinsiHapusSchema>;

export const wilayahKotaHapusSchema = z.object({
  version: z.number().int().min(1, "Version wajib."),
});
export type WilayahKotaHapus = z.infer<typeof wilayahKotaHapusSchema>;

export const wilayahKecamatanHapusSchema = z.object({
  version: z.number().int().min(1, "Version wajib."),
});
export type WilayahKecamatanHapus = z.infer<typeof wilayahKecamatanHapusSchema>;

export const wilayahKelurahanHapusSchema = z.object({
  version: z.number().int().min(1, "Version wajib."),
});
export type WilayahKelurahanHapus = z.infer<typeof wilayahKelurahanHapusSchema>;

// ---------------------------------------------------------------------------
// QUERY LIST lookup (server-side: page/limit/sort/search/filter — STD-04)
// ---------------------------------------------------------------------------

export interface WilayahListQuery {
  page?: number;
  limit?: number;
  /** Pencarian nama (ILIKE) — trigger setelah user selesai mengetik. */
  search?: string;
  sort?: string;
  /** Filter bapa berjenjang (kota→provinsi, kecamatan→kota, kelurahan→kecamatan). */
  idProvinsi?: number;
  idKota?: number;
  idKecamatan?: number;
  /** Filter kode pos persis (kelurahan). */
  kodePos?: string;
}
