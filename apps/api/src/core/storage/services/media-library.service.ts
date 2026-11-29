/**
 * MediaLibraryService — LIBRARY resmi unggah/unduh/hapus file untuk SEMUA
 * modul (backend). Satu jalur eksekusi untuk task upload:
 *
 *   validate (scope, ukuran 8 MB, mime) → SHA-256 → StorageService.put
 *   (S3/MinIO) → INSERT core_files + audit — dalam SATU transaksi.
 *
 * ATURAN STORAGE (direktif pemilik): TIDAK ada file yang ditulis ke folder
 * lokal apps — fisik file HANYA di S3/MinIO (bucket `nexierp`); buffer
 * diproses in-memory; pembacaan lewat presigned URL langsung ke MinIO.
 *
 * ddl/44 (keputusan pemilik 2026-11-08): file punya pemilik modul +
 * kategori library (`core_media_categories`, NULL modul = bersama). Hapus
 * = SOFT DELETE (deleted_at, version+1) — object MinIO TIDAK dihapus di
 * sini (sweep terpisah, deferred); hapus kategori → file terkait di-SET
 * NULL (jadi "Tanpa kategori"), aset TIDAK pernah ikut terhapus.
 *
 * Pemakaian dari modul lain (backend):
 *   constructor(private readonly media: MediaLibraryService) {}
 *   const file = await this.media.upload({scope: "po-attachment", ...}, actor);
 *   const url  = await this.media.signedUrlOf(file.entityId, {inline: true});
 *
 * Frontend memakai endpoint `/system/files` (FilesController → adapter tipis
 * di modules/core/files.service.ts) + library `lib/media.ts`.
 *
 * Query Drizzle (core_files, core_media_categories, core_modules, core_users)
 * hidup di repositories/files.repository.ts + repositories/
 * media-categories.repository.ts — service ini MURNI orkestrasi
 * (validasi → S3 → UnitOfWork tx → audit; urutan S3 DULU baru tx: gagal S3
 * = tanpa baris yatim di DB).
 */
import { createHash, randomUUID } from "node:crypto";
import type { Readable } from "node:stream";
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit/services/audit.service";
import type { AuditActor } from "@/core/audit/types/audit-types";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import { FilesRepository, type FileRow } from "@/core/storage/repositories/files.repository";
import { MediaCategoriesRepository } from "@/core/storage/repositories/media-categories.repository";
import { StorageService } from "@/core/storage/services/storage.service";
import {
  MAX_FILE_BYTES,
  mediaKindOf,
  type FileView,
  type MediaKategoriCreateInput,
  type MediaKategoriUpdateInput,
  type MediaKategoriView,
  type MediaKind,
  type MediaUploadInput,
} from "@/core/storage/types/media-types";

/** Klasifikasi jenis media — fungsi tetap diekspor dari service ini. */
export { mediaKindOf } from "@/core/storage/types/media-types";

/** Scopes diizinkan — format prefix modul `<modul>-<keperluan>` lowercase. */
const SCOPE_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Sanitasi nama file jadi segmen object key yang aman. */
function sanitizeName(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[^\w.\-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 80) || "file"
  );
}

@Injectable()
export class MediaLibraryService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly filesRepo: FilesRepository,
    private readonly kategoriRepo: MediaCategoriesRepository,
  ) {}

  /**
   * Simpan file (decode/Buffer → S3 → registry + audit, satu transaksi DB).
   * S3 dulu — gagal S3 = tidak ada baris registry (tanpa file yatim di DB).
   */
  async upload(
    input: MediaUploadInput,
    actor: AuditActor,
  ): Promise<FileView> {
    const scope = (input.scope ?? "").trim().toLowerCase();
    if (!SCOPE_PATTERN.test(scope)) {
      throw DomainError.validation([
        { field: "scope", message: `Format scope tidak valid (diterima: "${input.scope}").` },
      ]);
    }
    if (!input.fileName?.trim()) {
      throw DomainError.validation([{ field: "fileName", message: "Nama file wajib diisi." }]);
    }
    const buffer = input.buffer
      ? input.buffer
      : Buffer.from(input.dataBase64 ?? "", "base64");
    if (buffer.length === 0) {
      throw DomainError.validation([{ field: "dataBase64", message: "Isi file kosong." }]);
    }
    if (buffer.length > MAX_FILE_BYTES) {
      throw DomainError.of(
        "SYS-413",
        413,
        `Ukuran file ${buffer.length} byte melebihi batas ${MAX_FILE_BYTES} byte.`,
      );
    }
    const mimeType = (input.mimeType || "application/octet-stream").slice(0, 120);

    // ddl/44 — pemilik modul & kategori divalidasi SEBELUM S3 disentuh
    // (gagal cepat: FK tidak valid = 404 tanpa object yatim di MinIO).
    if (input.idCoreModules != null) {
      await this.assertModuleExists(this.db, input.idCoreModules);
    }
    if (input.idKategori != null) {
      await this.assertKategoriHidup(this.db, input.idKategori);
    }

    const entityId = randomUUID();
    const objectKey = `${scope}/${entityId}--${sanitizeName(input.fileName)}`;
    const sha256 = createHash("sha256").update(buffer).digest("hex");

    await this.storage.put(objectKey, buffer, mimeType);

    return this.uow.withTransaction(async (tx: Tx) => {
      const row: FileRow = await this.filesRepo.insert(
        {
          entityId,
          bucket: this.storage.bucketName,
          objectKey,
          originalName: input.fileName.slice(0, 200),
          mimeType,
          sizeBytes: buffer.length,
          checksumSha256: sha256,
          scope,
          idCoreUsers: actor.idCoreUsers,
          idCoreModules: input.idCoreModules ?? null,
          idCoreMediaCategories: input.idKategori ?? null,
        },
        tx,
      );
      await this.audit.appendOne(tx, {
        moduleKey: "system",
        entityType: "iam_media_file",
        entityId,
        action: "create",
        afterValue: {
          fileName: input.fileName,
          scope,
          sizeBytes: buffer.length,
          idCoreModules: input.idCoreModules ?? null,
          idKategori: input.idKategori ?? null,
        },
        actor,
      });
      return this.filesRepo.toView(row, actor.actorName);
    });
  }

  /**
   * Daftar file HIDUP (paginasi manual, terbaru dulu) — filter scope/search
   * + pemilik modul & kategori library (ddl/44). Soft-deleted tak pernah
   * tampil (deleted_at IS NULL wajib).
   */
  async list(req: {
    page?: number;
    limit?: number;
    scope?: string;
    search?: string;
    idCoreModules?: number;
    idKategori?: number;
  }): Promise<{ data: FileView[]; total: number; page: number; limit: number }> {
    return this.filesRepo.list(req);
  }

  /** Ambil satu baris registry HIDUP by entity_id ATAU id numerik. */
  async get(fileRef: string | number): Promise<FileView | null> {
    return this.filesRepo.findByRef(fileRef);
  }

  /**
   * Presigned URL GET — `inline: true` untuk preview di browser (iframe/img/
   * player); default attachment (unduh). Signature mengikat host klien
   * signing (MINIO_PUBLIC_ENDPOINT).
   */
  async signedUrlOf(
    fileRef: string | number,
    opts: { inline?: boolean; expiresInSeconds?: number } = {},
  ): Promise<{ id: string; fileId: number; kind: MediaKind; url: string; expiresIn: number } | null> {
    const row = await this.filesRepo.getRaw(fileRef);
    if (!row) return null;
    const expiresInSeconds = opts.expiresInSeconds ?? 3600;
    const url = await this.storage.signedGetUrl(row.objectKey, {
      expiresInSeconds,
      inline: opts.inline ?? false,
      fileName: row.originalName,
    });
    return {
      id: row.entityId,
      fileId: row.id,
      kind: mediaKindOf(row.mimeType),
      url,
      expiresIn: expiresInSeconds,
    };
  }

  /**
   * Stream object file HIDUP — jalur preview same-origin (endpoint
   * `/system/files/:id/raw`): row registry via getRaw (deleted_at IS NULL)
   * → GetObject INTERNAL MinIO (tanpa presign/domain publik). `null` bila
   * baris tidak ada / sudah soft-deleted (pemanggil memetakan ke 404
   * SYS-404 — pola signedUrlOf).
   */
  async streamOf(
    fileRef: string | number,
  ): Promise<{ stream: Readable; contentType: string; contentLength?: number; fileName: string } | null> {
    const row = await this.filesRepo.getRaw(fileRef);
    if (!row) return null;
    const info = await this.storage.getObjectInfo(row.objectKey);
    return { ...info, fileName: row.originalName };
  }

  /**
   * Hapus file — SOFT DELETE (ddl/44): `deleted_at=now()`, `version+1`
   * DALAM tx + audit. Object MinIO SENGAJA tidak dihapus di sini (konsumen
   * FK RESTRICT ecom/fin/hr tetap hidup; fisik dibersihkan sweep terpisah
   * yang di-defer). 404 bila file tak ada atau sudah terhapus.
   */
  async remove(fileRef: string | number, actor: AuditActor): Promise<{ ok: true }> {
    await this.uow.withTransaction(async (tx: Tx) => {
      const row = await this.filesRepo.getRawForUpdate(fileRef, tx);
      if (!row) throw DomainError.notFound(`File "${fileRef}" tidak ditemukan.`, "SYS-404");
      const updatedVersion = await this.filesRepo.softDelete(row.id, row.version + 1, tx);
      await this.audit.appendOne(tx, {
        moduleKey: "system",
        entityType: "iam_media_file",
        entityId: row.entityId,
        action: "delete",
        beforeValue: { fileName: row.originalName, scope: row.scope, version: row.version },
        afterValue: {
          fileName: row.originalName,
          scope: row.scope,
          version: updatedVersion ?? row.version + 1,
        },
        actor,
      });
    });
    return { ok: true };
  }

  // --- Kategori library (core_media_categories — ddl/44) ----------------------

  /**
   * Daftar kategori HIDUP + jumlah file hidup per kategori. Tanpa filter
   * modul = semua (global NULL + milik modul apa pun).
   */
  async listKategori(req: { idCoreModules?: number } = {}): Promise<MediaKategoriView[]> {
    return this.kategoriRepo.list(req);
  }

  /**
   * Tambah kategori — NULL modul = kategori bersama. Nama duplikat dalam
   * lingkup modul yang sama → 409 `NAMA_DIPAKAI` (ditegakkan juga unique
   * parsial DB `uq_core_media_categories_nama` sebagai jaring pengaman).
   */
  async createKategori(
    input: MediaKategoriCreateInput,
    actor: AuditActor,
  ): Promise<MediaKategoriView> {
    const nama = (input.nama ?? "").trim();
    if (!nama) {
      throw DomainError.validation([{ field: "nama", message: "Nama kategori wajib diisi." }]);
    }
    if (input.idCoreModules != null) {
      await this.assertModuleExists(this.db, input.idCoreModules);
    }
    await this.assertNamaBebas(this.db, nama, input.idCoreModules ?? null);
    return this.uow.withTransaction(async (tx: Tx) => {
      const row = await this.kategoriRepo.insert(
        {
          entityId: randomUUID(),
          idCoreModules: input.idCoreModules ?? null,
          nama: nama.slice(0, 100),
          keterangan: trimOrNull(input.keterangan),
        },
        tx,
      );
      await this.audit.appendOne(tx, {
        moduleKey: "system",
        entityType: "iam_media_kategori",
        entityId: row.entityId,
        action: "create",
        afterValue: { nama, idCoreModules: input.idCoreModules ?? null },
        actor,
      });
      return this.kategoriRepo.toKategoriView(row, 0);
    });
  }

  /**
   * Ubah kategori — optimistic lock: `version` body ≠ version row → 409
   * `VERSI_BENTROK`. Sukses → version+1 + updatedAt=now() + audit.
   */
  async updateKategori(
    idRef: string | number,
    input: MediaKategoriUpdateInput,
    actor: AuditActor,
  ): Promise<MediaKategoriView> {
    const id = parseNumericId(idRef, "id");
    return this.uow.withTransaction(async (tx: Tx) => {
      const row = await this.kategoriRepo.getHidupForUpdate(id, tx);
      if (!row) throw DomainError.notFound(`Kategori ${idRef} tidak ditemukan.`, "SYS-404");
      if (input.version !== row.version) {
        throw DomainError.conflict(
          `Kategori "${row.nama}" sudah diubah pihak lain — version body (${input.version}) ≠ version terkini (${row.version}).`,
          "VERSI_BENTROK",
        );
      }
      const targetModul =
        input.idCoreModules !== undefined ? input.idCoreModules ?? null : row.idCoreModules;
      if (input.idCoreModules != null && input.idCoreModules !== row.idCoreModules) {
        await this.assertModuleExists(tx, input.idCoreModules);
      }
      const nama = input.nama !== undefined ? input.nama.trim() : row.nama;
      if (!nama) {
        throw DomainError.validation([{ field: "nama", message: "Nama kategori wajib diisi." }]);
      }
      if (nama !== row.nama || targetModul !== row.idCoreModules) {
        await this.assertNamaBebas(tx, nama, targetModul, row.id);
      }
      const keterangan =
        input.keterangan !== undefined ? trimOrNull(input.keterangan) : row.keterangan;
      const updated = await this.kategoriRepo.update(
        row.id,
        {
          nama: nama.slice(0, 100),
          keterangan,
          idCoreModules: targetModul,
          version: row.version + 1,
        },
        tx,
      );
      await this.audit.appendOne(tx, {
        moduleKey: "system",
        entityType: "iam_media_kategori",
        entityId: row.entityId,
        action: "update",
        beforeValue: {
          nama: row.nama,
          keterangan: row.keterangan,
          idCoreModules: row.idCoreModules,
          version: row.version,
        },
        afterValue: {
          nama: updated!.nama,
          keterangan: updated!.keterangan,
          idCoreModules: updated!.idCoreModules,
          version: updated!.version,
        },
        actor,
      });
      const jumlahFile = await this.kategoriRepo.countLiveFiles(row.id, tx);
      return this.kategoriRepo.toKategoriView(updated!, jumlahFile);
    });
  }

  /**
   * Hapus kategori — SOFT DELETE + DALAM tx yang sama file hidup terkait
   * di-SET NULL (jadi "Tanpa kategori") — aset TIDAK pernah ikut terhapus
   * (ddl/44). 404 bila tak ada / sudah terhapus.
   */
  async removeKategori(idRef: string | number, actor: AuditActor): Promise<{ ok: true }> {
    const id = parseNumericId(idRef, "id");
    await this.uow.withTransaction(async (tx: Tx) => {
      const row = await this.kategoriRepo.getHidupForUpdate(id, tx);
      if (!row) throw DomainError.notFound(`Kategori ${idRef} tidak ditemukan.`, "SYS-404");
      await this.kategoriRepo.softDelete(row.id, row.version + 1, tx);
      await this.kategoriRepo.detachFiles(row.id, tx);
      await this.audit.appendOne(tx, {
        moduleKey: "system",
        entityType: "iam_media_kategori",
        entityId: row.entityId,
        action: "delete",
        beforeValue: {
          nama: row.nama,
          idCoreModules: row.idCoreModules,
          version: row.version,
        },
        actor,
      });
    });
    return { ok: true };
  }

  // --- internal ---------------------------------------------------------------

  /** Modul harus ada bila FK diisi (ddl/44) — 404 SYS-404. */
  private async assertModuleExists(executor: Db | Tx, id: number): Promise<void> {
    const exists = await this.filesRepo.moduleIdExists(id, executor);
    if (!exists) throw DomainError.notFound(`Modul ${id} tidak ditemukan.`, "SYS-404");
  }

  /** Kategori harus ada & hidup (deleted_at IS NULL) — 404 SYS-404. */
  private async assertKategoriHidup(executor: Db | Tx, id: number): Promise<void> {
    const exists = await this.kategoriRepo.hidupAda(id, executor);
    if (!exists) throw DomainError.notFound(`Kategori ${id} tidak ditemukan.`, "SYS-404");
  }

  /**
   * Nama kategori belum dipakai kategori HIDUP lain dalam lingkup modul
   * yang sama (NULL = lingkup global) — 409 `NAMA_DIPAKAI`.
   */
  private async assertNamaBebas(
    executor: Db | Tx,
    nama: string,
    idCoreModules: number | null,
    excludeId?: number,
  ): Promise<void> {
    const dipakai = await this.kategoriRepo.namaDipakai(nama, idCoreModules, excludeId, executor);
    if (dipakai) {
      throw DomainError.conflict(
        `Nama kategori "${nama}" sudah dipakai dalam lingkup modul yang sama.`,
        "NAMA_DIPAKAI",
      );
    }
  }
}

/** Trim keterangan — string kosong jadi NULL (kolom varchar(200), ddl/44). */
function trimOrNull(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  return v.length > 0 ? v.slice(0, 200) : null;
}

/** Ref id kategori harus integer positif (route `:id` string → angka). */
function parseNumericId(ref: string | number, field: string): number {
  const numeric = typeof ref === "number" ? ref : Number(ref);
  if (!Number.isInteger(numeric) || numeric <= 0) {
    throw DomainError.validation([{ field, message: `Id "${ref}" tidak valid.` }]);
  }
  return numeric;
}
