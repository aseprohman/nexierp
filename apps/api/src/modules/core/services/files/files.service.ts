/**
 * FilesService — ADAPTER tipis endpoint `/system/files` di atas LIBRARY
 * `MediaLibraryService` (core/storage) — SATU jalur eksekusi upload untuk
 * semua modul: validasi → S3/MinIO → registry `core_files` + audit.
 *
 * ddl/44: file punya pemilik modul + kategori library; hapus = SOFT DELETE
 * (deleted_at, version+1 — object MinIO dibersihkan sweep terpisah, di-
 * defer); kategori punya CRUD sendiri (optimistic lock `version`, hapus
 * kategori → file terkait jadi "Tanpa kategori" via SET NULL).
 *
 * Modul lain TIDAK lewat sini — inject `MediaLibraryService` langsung
 * (global, dari `@/core/storage`). Endpoint ini untuk kebutuhan frontend
 * (media library UI + komponen MediaViewer/MediaUploader web).
 *
 * ATURAN STORAGE: TIDAK ada file di folder lokal — fisik HANYA di S3/MinIO
 * (bucket `nexierp`), buffer in-memory, unduh via presigned URL MinIO.
 */
import type { Readable } from "node:stream";
import { Inject, Injectable } from "@nestjs/common";

import { AuditService, type AuditActor } from "@/core/audit";
import { DomainError } from "@/core/common";
import {
  MAX_FILE_BYTES,
  MediaLibraryService,
  type FileView,
  type MediaKategoriCreateInput,
  type MediaKategoriUpdateInput,
  type MediaKategoriView,
  type MediaUploadInput,
} from "@/core/storage";

/** Hasil stream object — dibungkus StreamableFile di controller. */
export interface FileStreamRaw {
  stream: Readable;
  contentType: string;
  contentLength?: number;
  fileName: string;
}

export { MAX_FILE_BYTES };
export type {
  FileView,
  MediaKategoriCreateInput,
  MediaKategoriUpdateInput,
  MediaKategoriView,
  MediaUploadInput,
};

@Injectable()
export class FilesService {
  constructor(private readonly media: MediaLibraryService) {}

  /** Unggah file (boleh bawa idCoreModules/idKategori — ddl/44) → library. */
  async upload(input: MediaUploadInput, actor: AuditActor): Promise<FileView> {
    return this.media.upload(input, actor);
  }

  /** Daftar file HIDUP (paginasi; filter scope/search/modul/kategori). */
  async list(req: {
    page?: number;
    limit?: number;
    scope?: string;
    search?: string;
    idCoreModules?: number;
    idKategori?: number;
  }): Promise<{
    data: FileView[];
    total: number;
    page: number;
    limit: number;
  }> {
    return this.media.list(req);
  }

  /**
   * Presigned URL — `inline` untuk preview (iframe/img/player), default
   * attachment (unduh). 404 `SYS-404` bila file tidak ada ATAU sudah
   * terhapus (deleted_at ≠ NULL — ddl/44).
   */
  async signedUrl(
    entityId: string,
    opts: { inline?: boolean; expiresInSeconds?: number } = {},
  ): Promise<{
    id: string;
    fileId: number;
    kind: string;
    url: string;
    expiresIn: number;
  }> {
    const res = await this.media.signedUrlOf(entityId, opts);
    if (!res)
      throw DomainError.notFound(
        `File "${entityId}" tidak ditemukan.`,
        "SYS-404",
      );
    return res;
  }

  /**
   * Hapus file — SOFT DELETE registry (deleted_at + version+1) DALAM tx +
   * audit. Object MinIO TIDAK dihapus di sini (sweep terpisah, deferred).
   */
  async remove(entityId: string, actor: AuditActor): Promise<{ ok: true }> {
    return this.media.remove(entityId, actor);
  }

  /**
   * Stream object file (endpoint `/system/files/:id/raw`) — preview
   * same-origin tanpa presigned URL/domain publik MinIO. 404 `SYS-404`
   * bila file tidak ada ATAU sudah terhapus (deleted_at ≠ NULL — ddl/44).
   */
  async streamRaw(fileId: string | number): Promise<FileStreamRaw> {
    const res = await this.media.streamOf(fileId);
    if (!res)
      throw DomainError.notFound(
        `File "${fileId}" tidak ditemukan.`,
        "SYS-404",
      );
    return res;
  }

  // --- Kategori library (ddl/44) ----------------------------------------------

  /** Daftar kategori hidup + jumlah file hidup per kategori. */
  async listKategori(req: { idCoreModules?: number } = {}): Promise<MediaKategoriView[]> {
    return this.media.listKategori(req);
  }

  /** Tambah kategori — duplikat nama dalam lingkup modul → 409 NAMA_DIPAKAI. */
  async createKategori(
    input: MediaKategoriCreateInput,
    actor: AuditActor,
  ): Promise<MediaKategoriView> {
    return this.media.createKategori(input, actor);
  }

  /** Ubah kategori — optimistic lock version (409 VERSI_BENTROK). */
  async updateKategori(
    id: string | number,
    input: MediaKategoriUpdateInput,
    actor: AuditActor,
  ): Promise<MediaKategoriView> {
    return this.media.updateKategori(id, input, actor);
  }

  /** Hapus kategori (soft) — file terkait jadi "Tanpa kategori" (SET NULL). */
  async removeKategori(id: string | number, actor: AuditActor): Promise<{ ok: true }> {
    return this.media.removeKategori(id, actor);
  }
}
