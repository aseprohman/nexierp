// Files CORE — media library terpusat: registry metadata (core_files) +
// object fisik MinIO. Kontrak lintas-modul (semua modul mengunggah via sini).

import { z } from "zod";

/** Body unggah — file dikirim base64 JSON (tanpa multipart; cap 8 MB server).
 *  `idCoreModules`/`idKategori` opsional — kategori NULL = "Tanpa kategori". */
export const uploadFileSchema = z.object({
  scope: z.string().min(1).max(48),
  fileName: z.string().min(1).max(200),
  mimeType: z.string().min(3).max(120),
  dataBase64: z.string().min(1),
  /** Modul pemilik unggahan (FK core_modules) — opsional. */
  idCoreModules: z.number().int().positive().nullish(),
  /** Kategori library (FK core_media_categories) — opsional. */
  idKategori: z.number().int().positive().nullish(),
});
export type UploadFileInput = z.infer<typeof uploadFileSchema>;

/** Jenis file untuk pemilihan preview komponen web. */
export const fileKindSchema = z.enum([
  "image",
  "pdf",
  "video",
  "audio",
  "file",
]);
export type FileKind = z.infer<typeof fileKindSchema>;

/** View satu file terdaftar (baris core_files — hasil upload & daftar). */
export const fileViewSchema = z.object({
  id: z.string(),
  fileId: z.number(),
  fileName: z.string(),
  mimeType: z.string(),
  kind: fileKindSchema,
  sizeBytes: z.number(),
  scope: z.string(),
  checksumSha256: z.string().nullable(),
  uploadedBy: z.string().nullable(),
  /** Modul pemilik & kategori library (ddl/44) — null = general/tanpa kategori. */
  idCoreModules: z.number().nullable(),
  idKategori: z.number().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type FileView = z.infer<typeof fileViewSchema>;

/* ------------------------------------------------------------------ */
/* Kategori media library (core_media_categories — ddl/44)              */
/* ------------------------------------------------------------------ */

/** View satu kategori (baris core_media_categories — soft delete aware). */
export const mediaKategoriViewSchema = z.object({
  id: z.number(),
  idCoreModules: z.number().nullable(),
  nama: z.string(),
  keterangan: z.string().nullable(),
  /** Jumlah file hidup dalam kategori (hitung server — badge FE). */
  jumlahFile: z.number().int(),
  version: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MediaKategoriView = z.infer<typeof mediaKategoriViewSchema>;

/** Body tambah kategori — idCoreModules null = kategori bersama. */
export const mediaKategoriCreateSchema = z.object({
  nama: z.string().trim().min(1, "Nama kategori wajib.").max(100),
  keterangan: z.string().trim().max(200).nullish(),
  idCoreModules: z.number().int().positive().nullish(),
});
export type MediaKategoriCreate = z.infer<typeof mediaKategoriCreateSchema>;

/** Ubah kategori — optimistic lock `version` (409 bila bentrok). */
export const mediaKategoriUpdateSchema = z
  .object({
    nama: z.string().trim().min(1).max(100).optional(),
    keterangan: z.string().trim().max(200).nullish(),
    idCoreModules: z.number().int().positive().nullish(),
    version: z.number().int().min(1),
  })
  .refine((v) => Object.keys(v).some((k) => k !== "version"), {
    message: "Sertakan minimal satu perubahan selain version.",
  });
export type MediaKategoriUpdate = z.infer<typeof mediaKategoriUpdateSchema>;

/** Presigned URL GET (1 jam) — hasil GET /system/files/:id/url. */
export const signedUrlSchema = z.object({
  id: z.string(),
  fileId: z.number(),
  kind: fileKindSchema,
  url: z.string(),
  expiresIn: z.number(),
});
export type SignedUrl = z.infer<typeof signedUrlSchema>;

/** Query daftar file (GET /system/files — filter scope/search + paginasi). */
export const filesListQuerySchema = z.object({
  scope: z.string().max(48).optional(),
  search: z.string().max(120).optional(),
  /** Filter modul pemilik & kategori library (ddl/44).
   *  `idKategori: 0` = khusus file TANPA kategori (sentinel null). */
  idCoreModules: z.coerce.number().int().positive().optional(),
  idKategori: z.coerce.number().int().min(0).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type FilesListQuery = z.infer<typeof filesListQuerySchema>;

/** Query daftar kategori (GET /system/files/kategori — filter modul). */
export const mediaKategoriListQuerySchema = z.object({
  idCoreModules: z.coerce.number().int().positive().optional(),
});
export type MediaKategoriListQuery = z.infer<typeof mediaKategoriListQuerySchema>;
