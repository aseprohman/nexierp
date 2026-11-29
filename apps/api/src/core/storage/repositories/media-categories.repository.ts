/**
 * MediaCategoriesRepository — SATU-SATUNYA pengguna schema Drizzle untuk
 * kategori library `core_media_categories` (ddl/44) di area storage kernel:
 * list (+ jumlah file hidup per kategori via leftJoin core_files), insert,
 * get FOR UPDATE (optimistic lock `version`), update, soft delete, cek nama
 * bebas per lingkup modul, count file hidup, dan detach file terkait
 * (hapus kategori → core_files.id_core_media_categories di-SET NULL — aset
 * TIDAK pernah ikut terhapus). Mapper baris → MediaKategoriView ikut di
 * sini (toKategoriView). Method menerima executor `Db | Tx` (default db —
 * baca non-transaksi); tulis selalu dipanggil service dengan tx UnitOfWork.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import { coreFiles, coreMediaCategories } from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type { MediaKategoriView } from "@/core/storage/types/media-types";

/** Baris core_media_categories mentah (Drizzle). */
export type KategoriRow = typeof coreMediaCategories.$inferSelect;

/** Nilai insert core_media_categories — dibangun service, dieksekusi repo. */
export type KategoriInsert = typeof coreMediaCategories.$inferInsert;

@Injectable()
export class MediaCategoriesRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** Mapper baris → view kategori — jumlahFile dihitung terpisah. */
  toKategoriView(row: KategoriRow, jumlahFile: number): MediaKategoriView {
    return {
      id: row.id,
      idCoreModules: row.idCoreModules,
      nama: row.nama,
      keterangan: row.keterangan,
      jumlahFile,
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /**
   * Daftar kategori HIDUP + jumlah file hidup per kategori. Tanpa filter
   * modul = semua (global NULL + milik modul apa pun).
   */
  async list(
    req: { idCoreModules?: number } = {},
    exec: Db | Tx = this.db,
  ): Promise<MediaKategoriView[]> {
    const filters = [isNull(coreMediaCategories.deletedAt)];
    if (req.idCoreModules) {
      filters.push(eq(coreMediaCategories.idCoreModules, req.idCoreModules));
    }
    const rows = await exec
      .select({
        kategori: coreMediaCategories,
        jumlahFile: sql<number>`count(${coreFiles.id})::int`,
      })
      .from(coreMediaCategories)
      .leftJoin(
        coreFiles,
        and(
          eq(coreFiles.idCoreMediaCategories, coreMediaCategories.id),
          isNull(coreFiles.deletedAt),
        ),
      )
      .where(and(...filters))
      .groupBy(coreMediaCategories.id)
      .orderBy(asc(coreMediaCategories.nama));
    return rows.map((r) => this.toKategoriView(r.kategori, Number(r.jumlahFile ?? 0)));
  }

  /** Simpan kategori baru (SELALU dalam tx create dari service). */
  async insert(values: KategoriInsert, exec: Db | Tx = this.db): Promise<KategoriRow> {
    const [row] = await exec.insert(coreMediaCategories).values(values).returning();
    return row!;
  }

  /** Kategori HIDUP + kunci baris (FOR UPDATE — ubah/hapus). */
  async getHidupForUpdate(id: number, exec: Db | Tx = this.db): Promise<KategoriRow | undefined> {
    const [row] = await exec
      .select()
      .from(coreMediaCategories)
      .where(and(eq(coreMediaCategories.id, id), isNull(coreMediaCategories.deletedAt)))
      .for("update")
      .limit(1);
    return row;
  }

  /** Ubah kategori — field dibangun service (optimistic lock), repo eksekusi. */
  async update(
    id: number,
    values: {
      nama: string;
      keterangan: string | null;
      idCoreModules: number | null;
      version: number;
    },
    exec: Db | Tx = this.db,
  ): Promise<KategoriRow | undefined> {
    const [updated] = await exec
      .update(coreMediaCategories)
      .set({
        nama: values.nama,
        keterangan: values.keterangan,
        idCoreModules: values.idCoreModules,
        version: values.version,
        updatedAt: new Date(),
      })
      .where(eq(coreMediaCategories.id, id))
      .returning();
    return updated;
  }

  /** SOFT DELETE kategori — deleted_at=now(), version+1. */
  async softDelete(id: number, nextVersion: number, exec: Db | Tx = this.db): Promise<void> {
    await exec
      .update(coreMediaCategories)
      .set({ deletedAt: new Date(), version: nextVersion, updatedAt: new Date() })
      .where(eq(coreMediaCategories.id, id));
  }

  /**
   * Detach file terkait (hapus kategori — ddl/44): core_files terkait
   * di-SET NULL → jadi "Tanpa kategori"; aset TIDAK pernah ikut terhapus.
   */
  async detachFiles(idKategori: number, exec: Db | Tx = this.db): Promise<void> {
    await exec
      .update(coreFiles)
      .set({ idCoreMediaCategories: null, updatedAt: new Date() })
      .where(eq(coreFiles.idCoreMediaCategories, idKategori));
  }

  /** Kategori ada & HIDUP (deleted_at IS NULL)? */
  async hidupAda(id: number, exec: Db | Tx = this.db): Promise<boolean> {
    const [row] = await exec
      .select({ id: coreMediaCategories.id })
      .from(coreMediaCategories)
      .where(and(eq(coreMediaCategories.id, id), isNull(coreMediaCategories.deletedAt)))
      .limit(1);
    return row !== undefined;
  }

  /**
   * Nama kategori sudah dipakai kategori HIDUP lain dalam lingkup modul
   * yang sama (NULL = lingkup global)? `excludeId` untuk update.
   */
  async namaDipakai(
    nama: string,
    idCoreModules: number | null,
    excludeId: number | undefined,
    exec: Db | Tx = this.db,
  ): Promise<boolean> {
    const conds = [
      eq(coreMediaCategories.nama, nama),
      isNull(coreMediaCategories.deletedAt),
      idCoreModules == null
        ? isNull(coreMediaCategories.idCoreModules)
        : eq(coreMediaCategories.idCoreModules, idCoreModules),
    ];
    if (excludeId != null) conds.push(ne(coreMediaCategories.id, excludeId));
    const [row] = await exec
      .select({ id: coreMediaCategories.id })
      .from(coreMediaCategories)
      .where(and(...conds))
      .limit(1);
    return row !== undefined;
  }

  /** Jumlah file HIDUP dalam satu kategori (badge FE). */
  async countLiveFiles(idKategori: number, exec: Db | Tx = this.db): Promise<number> {
    const [row] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(coreFiles)
      .where(and(eq(coreFiles.idCoreMediaCategories, idKategori), isNull(coreFiles.deletedAt)));
    return Number(row?.total ?? 0);
  }
}
