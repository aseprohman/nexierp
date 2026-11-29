/**
 * media-types — kosakata tipe & konstanta area storage/media library kernel.
 * MURNI: tanpa Nest, tanpa Drizzle — dipakai services/ + repositories/.
 * Baris mentah Drizzle (FileRow/KategoriRow) TIDAK di sini — milik repo
 * masing-masing (typeof coreFiles.$inferSelect).
 */

/** Batas ukuran file mentah (sebelum base64) — 8 MB. */
export const MAX_FILE_BYTES = 8 * 1024 * 1024;

/** Jenis media untuk preview — mirror `mediaKindOf` di `lib/media.ts` web. */
export type MediaKind = "image" | "pdf" | "video" | "audio" | "file";

/** View API — tanpa object_key internal; url hanya lewat sign. */
export interface FileView {
  /** Entity id (string) — dipakai endpoint sign/delete. */
  id: string;
  /** Id numerik core_files — dipakai modul yang merujuk file (mis. HR fileId). */
  fileId: number;
  fileName: string;
  mimeType: string;
  /** Jenis media untuk pemilihan preview (image/pdf/video/audio/file). */
  kind: MediaKind;
  sizeBytes: number;
  scope: string;
  checksumSha256: string | null;
  uploadedBy: string | null;
  /** Modul pemilik unggahan (ddl/44) — null = diunggah tanpa konteks modul. */
  idCoreModules: number | null;
  /** Kategori library (ddl/44) — null = "Tanpa kategori". */
  idKategori: number | null;
  createdAt: string;
  updatedAt: string;
}

/** Input upload — data sudah base64 (dari endpoint) atau buffer (internal). */
export interface MediaUploadInput {
  scope: string;
  fileName: string;
  mimeType: string;
  /** Base64 murni (tanpa prefix data:) — wajib bila `buffer` tidak diberikan. */
  dataBase64?: string;
  /** Alternatif inline untuk pemanggil internal yang sudah punya Buffer. */
  buffer?: Buffer;
  /** Modul pemilik unggahan (FK core_modules, ddl/44) — opsional. */
  idCoreModules?: number | null;
  /** Kategori library (FK core_media_categories, ddl/44) — opsional. */
  idKategori?: number | null;
}

/** View satu kategori library (baris core_media_categories — ddl/44). */
export interface MediaKategoriView {
  id: number;
  /** NULL = kategori bersama lintas modul. */
  idCoreModules: number | null;
  nama: string;
  keterangan: string | null;
  /** Jumlah file HIDUP dalam kategori (hitung server — badge FE). */
  jumlahFile: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

/** Input tambah kategori — idCoreModules null/absen = kategori bersama. */
export interface MediaKategoriCreateInput {
  nama: string;
  keterangan?: string | null;
  idCoreModules?: number | null;
}

/** Input ubah kategori — optimistic lock `version` (409 VERSI_BENTROK). */
export interface MediaKategoriUpdateInput {
  nama?: string;
  keterangan?: string | null;
  idCoreModules?: number | null;
  version: number;
}

/** Klasifikasi jenis media dari mime — sumber tunggal preview backend+web. */
export function mediaKindOf(mimeType: string): MediaKind {
  const mime = (mimeType || "").toLowerCase();
  if (mime.startsWith("image/")) return "image";
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return "file";
}
