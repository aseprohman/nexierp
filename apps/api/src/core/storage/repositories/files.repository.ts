/**
 * FilesRepository — SATU-SATUNYA pengguna schema Drizzle untuk registry
 * `core_files` (ddl/01c + ddl/44) di area storage kernel: insert upload,
 * list (paginasi + filter scope/search/modul/kategori), get by id/entity_id
 * (HIDUP — deleted_at IS NULL), getRaw/getRawForUpdate, soft delete, dan
 * lookup FK pemilik modul (core_modules). Mapper baris → FileView ikut di
 * sini (toView). Method menerima executor `Db | Tx` (default db — baca
 * non-transaksi); operasi tulis upload/hapus selalu dipanggil service
 * dengan tx dari UnitOfWork.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, desc, eq, ilike, isNull, sql } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import { coreFiles, coreModules, coreUsers } from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";
import { mediaKindOf, type FileView } from "@/core/storage/types/media-types";

/** Baris core_files mentah (Drizzle). */
export type FileRow = typeof coreFiles.$inferSelect;

/** Nilai insert core_files — dibangun service (upload), dieksekusi repo. */
export type FileInsert = typeof coreFiles.$inferInsert;

@Injectable()
export class FilesRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * Mapper baris → view API (tanpa object_key internal; url hanya lewat
   * sign) — dipakai insert/list/get di repo dan service (upload).
   */
  toView(row: FileRow, uploaderName: string | null): FileView {
    return {
      id: row.entityId,
      fileId: row.id,
      fileName: row.originalName,
      mimeType: row.mimeType,
      kind: mediaKindOf(row.mimeType),
      sizeBytes: Number(row.sizeBytes),
      scope: row.scope,
      checksumSha256: row.checksumSha256,
      uploadedBy: uploaderName,
      idCoreModules: row.idCoreModules,
      idKategori: row.idCoreMediaCategories,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /** Simpan baris registry file (SELALU dalam tx upload dari service). */
  async insert(values: FileInsert, exec: Db | Tx = this.db): Promise<FileRow> {
    const [row] = await exec.insert(coreFiles).values(values).returning();
    return row!;
  }

  /**
   * Daftar file HIDUP (paginasi manual, terbaru dulu) — filter scope/search
   * + pemilik modul & kategori library (ddl/44). Soft-deleted tak pernah
   * tampil (deleted_at IS NULL wajib).
   */
  async list(
    req: {
      page?: number;
      limit?: number;
      scope?: string;
      search?: string;
      idCoreModules?: number;
      idKategori?: number;
    },
    exec: Db | Tx = this.db,
  ): Promise<{ data: FileView[]; total: number; page: number; limit: number }> {
    const page = req.page ?? 1;
    const limit = req.limit ?? 50;
    const filters = [isNull(coreFiles.deletedAt)];
    if (req.scope) filters.push(eq(coreFiles.scope, req.scope));
    if (req.search) filters.push(ilike(coreFiles.originalName, `%${req.search}%`));
    if (req.idCoreModules) filters.push(eq(coreFiles.idCoreModules, req.idCoreModules));
    if (req.idKategori !== undefined) {
      // 0 = sentinel "tanpa kategori" — file yang FK kategorinya NULL.
      filters.push(
        req.idKategori > 0
          ? eq(coreFiles.idCoreMediaCategories, req.idKategori)
          : isNull(coreFiles.idCoreMediaCategories),
      );
    }
    const where = and(...filters);

    const rows = await exec
      .select({ file: coreFiles, uploaderName: coreUsers.name })
      .from(coreFiles)
      .leftJoin(coreUsers, eq(coreUsers.id, coreFiles.idCoreUsers))
      .where(where)
      .orderBy(desc(coreFiles.createdAt))
      .limit(limit)
      .offset((page - 1) * limit);
    const [countRow] = await exec
      .select({ total: sql<string>`count(*)` })
      .from(coreFiles)
      .where(where);

    return {
      data: rows.map((r) => this.toView(r.file, r.uploaderName ?? null)),
      total: Number(countRow?.total ?? 0),
      page,
      limit,
    };
  }

  /** Ambil satu view registry HIDUP by entity_id ATAU id numerik. */
  async findByRef(fileRef: string | number, exec: Db | Tx = this.db): Promise<FileView | null> {
    const numeric = typeof fileRef === "number" ? fileRef : Number(fileRef);
    const where =
      Number.isInteger(numeric) && numeric > 0
        ? eq(coreFiles.id, numeric)
        : eq(coreFiles.entityId, String(fileRef));
    const [row] = await exec
      .select()
      .from(coreFiles)
      .where(and(where, isNull(coreFiles.deletedAt)))
      .limit(1);
    if (!row) return null;
    const [uploader] = row.idCoreUsers
      ? await exec
          .select({ name: coreUsers.name })
          .from(coreUsers)
          .where(eq(coreUsers.id, row.idCoreUsers))
          .limit(1)
      : [];
    return this.toView(row, uploader?.name ?? null);
  }

  /** Baris mentah registry HIDUP by id/entity_id (untuk sign — object key). */
  async getRaw(fileRef: string | number, exec: Db | Tx = this.db): Promise<FileRow | undefined> {
    const numeric = typeof fileRef === "number" ? fileRef : Number(fileRef);
    const where =
      Number.isInteger(numeric) && numeric > 0 && String(numeric) === String(fileRef)
        ? eq(coreFiles.id, numeric)
        : eq(coreFiles.entityId, String(fileRef));
    const [row] = await exec
      .select()
      .from(coreFiles)
      .where(and(where, isNull(coreFiles.deletedAt)))
      .limit(1);
    return row;
  }

  /** Baris mentah registry HIDUP + kunci baris (FOR UPDATE — hapus). */
  async getRawForUpdate(
    fileRef: string | number,
    exec: Db | Tx = this.db,
  ): Promise<FileRow | undefined> {
    const numeric = typeof fileRef === "number" ? fileRef : Number(fileRef);
    const where =
      Number.isInteger(numeric) && numeric > 0 && String(numeric) === String(fileRef)
        ? eq(coreFiles.id, numeric)
        : eq(coreFiles.entityId, String(fileRef));
    const [row] = await exec
      .select()
      .from(coreFiles)
      .where(and(where, isNull(coreFiles.deletedAt)))
      .for("update")
      .limit(1);
    return row;
  }

  /** SOFT DELETE (ddl/44) — deleted_at=now(), version+1; kembalikan version. */
  async softDelete(
    id: number,
    nextVersion: number,
    exec: Db | Tx = this.db,
  ): Promise<number | null> {
    const [updated] = await exec
      .update(coreFiles)
      .set({ deletedAt: new Date(), version: nextVersion, updatedAt: new Date() })
      .where(eq(coreFiles.id, id))
      .returning({ version: coreFiles.version });
    return updated?.version ?? null;
  }

  /** Lookup FK pemilik modul (ddl/44) — id core_modules ada? */
  async moduleIdExists(id: number, exec: Db | Tx = this.db): Promise<boolean> {
    const [row] = await exec
      .select({ id: coreModules.id })
      .from(coreModules)
      .where(eq(coreModules.id, id))
      .limit(1);
    return row !== undefined;
  }
}
