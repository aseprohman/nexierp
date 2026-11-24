/**
 * MasterRepository — SATU-SATUNYA pengguna schema Drizzle fitur MASTER
 * backoffice modul ECOM: kategori (D-21), katalog_online + media (D-20),
 * kupon, flash_sale + item, banner. Mirror `core/database/schema/ecom.ts`
 * (ddl/36+50+65+67) — mapping BARIS → VIEW kontrak `@nexierp/schemas`
 * ecom/views.ts (guard G8) persis.
 *
 * Semua method menerima executor `Db | Tx`; nilai INSERT/UPDATE dibangun
 * service. Join produk INV hidup untuk produk-opsi & validasi BR06
 * (`inv_produk` — schema core/database, read-only).
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, lte, or, sql, type SQL } from "drizzle-orm";

import {
  buildPage,
  drizzlePageBounds,
  type Page,
  type SortColumnMap,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { coreFiles, coreKelurahan } from "@/core/database/schema/core";
import {
  ecomBanner,
  ecomFlashSale,
  ecomFlashSaleItem,
  ecomKategori,
  ecomKatalogMedia,
  ecomKatalogOnline,
  ecomKupon,
  ecomPesananWeb,
} from "@/core/database/schema/ecom";
import { invGudang, invProduk } from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import { newEntityId } from "@/core/numbering";
import {
  KODE_ERROR_ECOM,
  type EcomBannerAdminView,
  type EcomFlashAdminView,
  type EcomKategoriAdminView,
  type EcomKatalogAdminView,
  type EcomKuponAdminView,
  type EcomProdukCardView,
} from "@nexierp/schemas";

import { angka, angka0, iso, isoRequired, parseIdParam, tanggalIso } from "@/modules/ecom/shared/views";
import { errTidakAdaData, errUnik } from "@/modules/ecom/domain/errors";

/* ------------------------------------------------------------------ */
/* Baris mentah                                                        */
/* ------------------------------------------------------------------ */

export type KategoriRow = typeof ecomKategori.$inferSelect;
export type KatalogRow = typeof ecomKatalogOnline.$inferSelect;
export type MediaRow = typeof ecomKatalogMedia.$inferSelect;
export type KuponRow = typeof ecomKupon.$inferSelect;
export type FlashRow = typeof ecomFlashSale.$inferSelect;
export type FlashItemRow = typeof ecomFlashSaleItem.$inferSelect;
export type BannerRow = typeof ecomBanner.$inferSelect;
export type KatalogBaru = typeof ecomKatalogOnline.$inferInsert;
export type KatalogUbahSet = Partial<typeof ecomKatalogOnline.$inferInsert>;
export type KategoriBaru = typeof ecomKategori.$inferInsert;
export type KategoriUbahSet = Partial<typeof ecomKategori.$inferInsert>;
export type KuponBaru = typeof ecomKupon.$inferInsert;
export type KuponUbahSet = Partial<typeof ecomKupon.$inferInsert>;
export type FlashBaru = typeof ecomFlashSale.$inferInsert;
export type FlashUbahSet = Partial<typeof ecomFlashSale.$inferInsert>;
export type BannerBaru = typeof ecomBanner.$inferInsert;
export type BannerUbahSet = Partial<typeof ecomBanner.$inferInsert>;

/** Baris produk INV hidup utk pilihan produk katalog (BR06). */
export interface ProdukInvOpsi {
  idInvProduk: number;
  entityIdInv: string;
  kodeProduk: string;
  nama: string;
  hargaJual: number | null;
  beratGram: number | null;
  adalahIndukVarian: boolean;
}

/** Baris katalog + produk INV ringkas (validasi BR06 & produk-opsi). */
export interface KatalogDenganProduk {
  katalog: KatalogRow;
  produk: { kodeProduk: string; nama: string; hargaJual: string | null; beratGram: number | null; status: string; deletedAt: Date | null } | null;
}

/* ------------------------------------------------------------------ */
/* Mapper                                                              */
/* ------------------------------------------------------------------ */

/** URL media relatif API — endpoint presigned `GET /system/files/:id/url`. */
function urlFile(entityId: string | null): string | null {
  return entityId ? `/system/files/${entityId}/url` : null;
}

/** Mapper kategori → EcomKategoriAdminView (admin = publik + version optimistic; jumlahProduk readmodel by query). */
function toKategoriView(row: KategoriRow, jumlahProduk: number, fileEntityId: string | null): EcomKategoriAdminView {
  return {
    id: row.id,
    entityId: row.entityId,
    slug: row.slug,
    nama: row.nama,
    labelPendek: row.labelPendek,
    deskripsi: row.deskripsi,
    fileId: row.idCoreFiles ?? null,
    thumbnailUrl: urlFile(fileEntityId),
    urutan: row.urutan,
    status: row.status,
    jumlahProduk,
    version: row.version,
  };
}

/** Subquery readmodel jumlah produk PUBLIK per kategori (D-31 — dipakai list & view by id). */
function sqlJumlahProdukPublik(): SQL<number> {
  return sql<number>`(
    SELECT count(*)::int FROM ${ecomKatalogOnline} k
    WHERE k.id_ecom_kategori = ${ecomKategori.id}
      AND k.status = 'PUBLIK' AND k.deleted_at IS NULL
  )`;
}

/** Mapper katalog + produk + media + kategori → EcomKatalogAdminView persis. */
function toKatalogAdminView(
  row: KatalogRow,
  produk: KatalogDenganProduk["produk"],
  media: Array<MediaRow & { fileEntityId: string | null }>,
  fileEntityId: string | null,
  kategori: { slug: string | null; nama: string | null } = { slug: null, nama: null },
): EcomKatalogAdminView {
  const cover = urlFile(fileEntityId);
  return {
    id: row.id,
    entityId: row.entityId,
    slug: row.slug,
    judul: row.judul,
    hargaWeb: angka(row.hargaWeb) ?? 0,
    badge: row.badge,
    ratingRataCache: angka(row.ratingRataCache),
    ulasanCountCache: row.ulasanCountCache,
    terjualCache: row.terjualCache,
    coverUrl: cover,
    idCoreFiles: row.idCoreFiles ?? null,
    qtyTersediaCache: row.qtyTersediaCache,
    deskripsi: row.deskripsi,
    highlights: row.highlights ?? [],
    preOrder: row.preOrder,
    catatanPreOrder: row.catatanPreOrder,
    batasTampilStok: row.batasTampilStok ?? 5,
    kategoriSlug: kategori.slug,
    kategoriNama: kategori.nama,
    media: media.map((m) => ({
      id: m.id,
      jenis: m.jenis,
      url: urlFile(m.fileEntityId),
      alt: m.alt,
    })),
    idInvProduk: row.idInvProduk,
    produkKode: produk?.kodeProduk ?? null,
    produkNama: produk?.nama ?? null,
    status: row.status,
    perluDitinjau: row.perluDitinjau,
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

/** Mapper kupon → EcomKuponAdminView persis. */
function toKuponView(row: KuponRow, terikatProduk: string | null): EcomKuponAdminView {
  return {
    id: row.id,
    entityId: row.entityId,
    kode: row.kode,
    nama: row.nama,
    jenis: row.jenis,
    persen: angka(row.persen),
    nilai: angka(row.nilai),
    nilaiMaks: angka(row.nilaiMaks),
    syaratMinimum: angka0(row.syaratMinimum),
    periodeMulai: row.periodeMulai ?? "",
    periodeBerakhir: row.periodeBerakhir ?? "",
    kuotaTotal: row.kuotaTotal,
    kuotaPerPelanggan: row.kuotaPerPelanggan,
    kuotaTerpakai: row.kuotaTerpakai,
    status: row.status,
    terikatProduk,
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

/** Mapper flash → EcomFlashAdminView persis (item join slug/judul katalog). */
function toFlashView(row: FlashRow, items: Array<FlashItemRow & { slugKatalog: string | null; judulKatalog: string | null }>): EcomFlashAdminView {
  return {
    id: row.id,
    entityId: row.entityId,
    nomor: row.nomor,
    judul: row.judul,
    periodeMulai: isoRequired(row.periodeMulai),
    periodeBerakhir: isoRequired(row.periodeBerakhir),
    status: row.status,
    items: items.map((i) => ({
      id: i.id,
      idEcomKatalogOnline: i.idEcomKatalogOnline,
      slug: i.slugKatalog,
      judul: i.judulKatalog,
      hargaFlash: angka0(i.hargaFlash),
      kuota: i.kuota,
      terpakai: i.terpakai,
    })),
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

/** Mapper banner → EcomBannerAdminView persis. */
function toBannerView(row: BannerRow, gambarEntityId: string | null): EcomBannerAdminView {
  return {
    id: row.id,
    entityId: row.entityId,
    judul: row.judul,
    posisi: row.posisi,
    tautan: row.tautan,
    gambarUrl: urlFile(gambarEntityId),
    urutan: row.urutan,
    periodeMulai: iso(row.periodeMulai),
    periodeBerakhir: iso(row.periodeBerakhir),
    status: row.status,
    alasanNonaktif: row.alasanNonaktif,
    version: row.version,
    createdAt: isoRequired(row.createdAt),
  };
}

/* ------------------------------------------------------------------ */
/* Repository                                                          */
/* ------------------------------------------------------------------ */

@Injectable()
export class MasterRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================= KATEGORI ================= */

  /** Daftar kategori admin (page; filter q/status; jumlah produk PUBLIK + thumbnail). */
  async listKategori(exec: Db | Tx, query: unknown): Promise<Page<EcomKategoriAdminView>> {
    const req = parsePage(query);
    const search = req.filters["q"] || undefined;
    const status = req.filters["status"] || undefined;
    const where = and(
      isNull(ecomKategori.deletedAt),
      search ? ilike(ecomKategori.nama, `%${search}%`) : undefined,
      status ? eq(ecomKategori.status, status as "AKTIF" | "NONAKTIF") : undefined,
    );
    const rows = await exec
      .select({
        t: ecomKategori,
        fileEntityId: coreFiles.entityId,
        jumlahProduk: sqlJumlahProdukPublik(),
      })
      .from(ecomKategori)
      .leftJoin(coreFiles, eq(coreFiles.id, ecomKategori.idCoreFiles))
      .where(where)
      .orderBy(asc(ecomKategori.urutan), asc(ecomKategori.nama))
      .limit(req.limit)
      .offset(req.offset);
    const [total] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(ecomKategori)
      .where(where);
    return buildPage(rows.map((r) => toKategoriView(r.t, r.jumlahProduk, r.fileEntityId)), total?.total ?? 0, req);
  }

  /** Muat kategori hidup by id — null bila tidak ada. */
  async kategoriById(exec: Db | Tx, id: number): Promise<KategoriRow | null> {
    const [row] = await exec
      .select()
      .from(ecomKategori)
      .where(and(isNull(ecomKategori.deletedAt), eq(ecomKategori.id, id)))
      .limit(1);
    return row ?? null;
  }

  /** Assert kategori hidup — 404 ECOM-003 bila tidak ada. */
  async assertKategori(exec: Db | Tx, id: number): Promise<KategoriRow> {
    const row = await this.kategoriById(exec, id);
    if (!row) throw errTidakAdaData(`Kategori id ${id} tidak ditemukan.`);
    return row;
  }

  /**
   * View kategori hidup by id (join core_files utk thumbnail — pola
   * `katalogById`): view admin EcomKategoriAdminView (+version) utk jawaban bentuk/ubah.
   */
  async kategoriViewById(exec: Db | Tx, id: number): Promise<EcomKategoriAdminView | null> {
    const [row] = await exec
      .select({
        t: ecomKategori,
        fileEntityId: coreFiles.entityId,
        jumlahProduk: sqlJumlahProdukPublik(),
      })
      .from(ecomKategori)
      .leftJoin(coreFiles, eq(coreFiles.id, ecomKategori.idCoreFiles))
      .where(and(isNull(ecomKategori.deletedAt), eq(ecomKategori.id, id)))
      .limit(1);
    return row ? toKategoriView(row.t, row.jumlahProduk, row.fileEntityId) : null;
  }

  /**
   * Assert file core_files HIDUP (deleted_at IS NULL) by id — validasi attach
   * thumbnail kategori (ddl/80). Pola validasi fileId media katalog
   * (`entityIdFiles` + 404) + syarat hidup kontrak fitur; FK RESTRICT
   * melindungi hard-delete, soft-delete dicek di sini.
   */
  async assertFileHidup(exec: Db | Tx, id: number): Promise<void> {
    const [row] = await exec
      .select({ id: coreFiles.id })
      .from(coreFiles)
      .where(and(eq(coreFiles.id, id), isNull(coreFiles.deletedAt)))
      .limit(1);
    if (!row) throw errTidakAdaData(`file id ${id} tidak ditemukan (core_files).`);
  }

  /** Slug kategori hidup sudah dipakai baris lain? (ECOM-001). */
  async slugKategoriDipakai(exec: Db | Tx, slug: string, kecualiId: number | null): Promise<boolean> {
    const [row] = await exec
      .select({ id: ecomKategori.id })
      .from(ecomKategori)
      .where(
        and(
          isNull(ecomKategori.deletedAt),
          eq(ecomKategori.slug, slug),
          kecualiId != null ? sql`${ecomKategori.id} <> ${kecualiId}` : undefined,
        ),
      )
      .limit(1);
    return row != null;
  }

  /** Insert kategori (entity_id & kolom dibangun service). */
  async insertKategori(exec: Db | Tx, values: KategoriBaru): Promise<KategoriRow> {
    try {
      const [row] = await exec.insert(ecomKategori).values(values).returning();
      return row;
    } catch (e) {
      if (kodePg(e) === "23505") throw errUnik("slug kategori bentrok (ECOM-001).");
      throw e;
    }
  }

  /** Update kategori by id — kembalikan baris setelah update. */
  async updateKategori(exec: Db | Tx, id: number, set: KategoriUbahSet): Promise<KategoriRow> {
    const [row] = await exec
      .update(ecomKategori)
      .set(set)
      .where(and(isNull(ecomKategori.deletedAt), eq(ecomKategori.id, id)))
      .returning();
    if (!row) throw errTidakAdaData(`Kategori id ${id} tidak ditemukan.`);
    return row;
  }

  /** Soft-delete kategori (deleted_at + version+1 — STD-02). */
  async hapusKategori(exec: Db | Tx, id: number, versionBaru: number): Promise<void> {
    await exec
      .update(ecomKategori)
      .set({ deletedAt: new Date(), version: versionBaru, updatedAt: new Date() })
      .where(and(isNull(ecomKategori.deletedAt), eq(ecomKategori.id, id)));
  }

  /* ================= KATALOG ================= */

  /** Peta sort whitelist list katalog. */
  private static readonly SORT_KATALOG: SortColumnMap = {
    judul: ecomKatalogOnline.judul,
    status: ecomKatalogOnline.status,
    created_at: ecomKatalogOnline.createdAt,
    createdAt: ecomKatalogOnline.createdAt,
    updatedAt: ecomKatalogOnline.updatedAt,
  };

  /** Daftar katalog admin (page; filter status/kategori/q) + produk + media. */
  async listKatalog(exec: Db | Tx, query: unknown): Promise<Page<EcomKatalogAdminView>> {
    const req = parsePage(query);
    const f = req.filters;
    const status = f["status"] || undefined;
    const kategoriSlug = f["kategori"] || undefined;
    const q = f["q"] || undefined;
    const where = and(
      isNull(ecomKatalogOnline.deletedAt),
      status ? eq(ecomKatalogOnline.status, status as "DRAFT" | "PUBLIK" | "TERSEMBUNYI" | "DIHENTIKAN") : undefined,
      kategoriSlug ? eq(ecomKategori.slug, kategoriSlug) : undefined,
      q ? ilike(ecomKatalogOnline.judul, `%${q}%`) : undefined,
    );
    const bounds = drizzlePageBounds(req, MasterRepository.SORT_KATALOG);
    const rows = await exec
      .select({
        k: ecomKatalogOnline,
        kodeProduk: invProduk.kodeProduk,
        namaProduk: invProduk.nama,
        hargaJual: invProduk.hargaJual,
        beratGram: invProduk.beratGram,
        statusProduk: invProduk.status,
        deletedAtProduk: invProduk.deletedAt,
        kategoriSlug: ecomKategori.slug,
        kategoriNama: ecomKategori.nama,
      })
      .from(ecomKatalogOnline)
      .innerJoin(invProduk, eq(invProduk.id, ecomKatalogOnline.idInvProduk))
      .leftJoin(ecomKategori, eq(ecomKategori.id, ecomKatalogOnline.idEcomKategori))
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [desc(ecomKatalogOnline.createdAt)]))
      .limit(bounds.limit)
      .offset(bounds.offset);
    const [total] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(ecomKatalogOnline)
      .leftJoin(ecomKategori, eq(ecomKategori.id, ecomKatalogOnline.idEcomKategori))
      .where(where);
    // Media + cover per halaman (satu query — anti N+1).
    const ids = rows.map((r) => r.k.id);
    const media = ids.length > 0 ? await this.mediaByKatalog(exec, ids) : [];
    const fileIds = [...new Set(rows.map((r) => r.k.idCoreFiles).filter((v): v is number => v != null))];
    const fileMap = fileIds.length > 0 ? await this.entityIdFiles(exec, fileIds) : new Map<number, string>();
    return buildPage(
      rows.map((r) =>
        toKatalogAdminView(
          r.k,
          {
            kodeProduk: r.kodeProduk,
            nama: r.namaProduk,
            hargaJual: r.hargaJual,
            beratGram: r.beratGram,
            status: r.statusProduk,
            deletedAt: r.deletedAtProduk,
          },
          media.filter((m) => m.idEcomKatalogOnline === r.k.id),
          r.k.idCoreFiles != null ? (fileMap.get(r.k.idCoreFiles) ?? null) : null,
          { slug: r.kategoriSlug ?? null, nama: r.kategoriNama ?? null },
        ),
      ),
      total?.total ?? 0,
      req,
    );
  }

  /** Muat katalog hidup by id + produk INV + media (detail admin). */
  async katalogById(exec: Db | Tx, id: number): Promise<EcomKatalogAdminView | null> {
    const [row] = await exec
      .select({
        k: ecomKatalogOnline,
        kodeProduk: invProduk.kodeProduk,
        namaProduk: invProduk.nama,
        hargaJual: invProduk.hargaJual,
        beratGram: invProduk.beratGram,
        statusProduk: invProduk.status,
        deletedAtProduk: invProduk.deletedAt,
      })
      .from(ecomKatalogOnline)
      .innerJoin(invProduk, eq(invProduk.id, ecomKatalogOnline.idInvProduk))
      .where(and(isNull(ecomKatalogOnline.deletedAt), eq(ecomKatalogOnline.id, id)))
      .limit(1);
    if (!row) return null;
    const media = await this.mediaByKatalog(exec, [id]);
    const fileMap = row.k.idCoreFiles != null ? await this.entityIdFiles(exec, [row.k.idCoreFiles]) : new Map<number, string>();
    const kategoriSlug = row.k.idEcomKategori != null
      ? (await exec
          .select({ slug: ecomKategori.slug, nama: ecomKategori.nama })
          .from(ecomKategori)
          .where(eq(ecomKategori.id, row.k.idEcomKategori))
          .limit(1))[0]
      : undefined;
    return toKatalogAdminView(
      row.k,
      {
        kodeProduk: row.kodeProduk,
        nama: row.namaProduk,
        hargaJual: row.hargaJual,
        beratGram: row.beratGram,
        status: row.statusProduk,
        deletedAt: row.deletedAtProduk,
      },
      media,
      row.k.idCoreFiles != null ? (fileMap.get(row.k.idCoreFiles) ?? null) : null,
      { slug: kategoriSlug?.slug ?? null, nama: kategoriSlug?.nama ?? null },
    );
  }

  /** Baris katalog hidup by id (murni baris — dipakai service). */
  async katalogRowById(exec: Db | Tx, id: number): Promise<KatalogRow | null> {
    const [row] = await exec
      .select()
      .from(ecomKatalogOnline)
      .where(and(isNull(ecomKatalogOnline.deletedAt), eq(ecomKatalogOnline.id, id)))
      .limit(1);
    return row ?? null;
  }

  /** Assert katalog hidup — 404 ECOM-003. */
  async assertKatalog(exec: Db | Tx, id: number): Promise<KatalogRow> {
    const row = await this.katalogRowById(exec, id);
    if (!row) throw errTidakAdaData(`Katalog id ${id} tidak ditemukan.`);
    return row;
  }

  /** Baris katalog hidup by slug (tambah-keranjang/wishlist by slug). */
  async katalogRowBySlug(exec: Db | Tx, slug: string): Promise<KatalogRow | null> {
    const [row] = await exec
      .select()
      .from(ecomKatalogOnline)
      .where(and(isNull(ecomKatalogOnline.deletedAt), eq(ecomKatalogOnline.slug, slug)))
      .limit(1);
    return row ?? null;
  }

  /** Katalog yang cache ketersediaannya stale (M22 read-through — F02). */
  async katalogStale(exec: Db | Tx, ids: number[], batas: Date): Promise<Array<{ id: number; idInvProduk: number }>> {
    if (ids.length === 0) return [];
    return exec
      .select({ id: ecomKatalogOnline.id, idInvProduk: ecomKatalogOnline.idInvProduk })
      .from(ecomKatalogOnline)
      .where(
        and(
          isNull(ecomKatalogOnline.deletedAt),
          inArray(ecomKatalogOnline.id, ids),
          or(isNull(ecomKatalogOnline.cacheDiperbaruiAt), sql`${ecomKatalogOnline.cacheDiperbaruiAt} < ${batas}`),
        ),
      );
  }

  /** Produk INV hidup by id (BR06 — validasi katalog bentuk). */
  async produkInvById(exec: Db | Tx, id: number): Promise<{ id: number; entityId: string; kodeProduk: string; nama: string; hargaJual: string | null; beratGram: number | null; status: string; deletedAt: Date | null; idInvProdukInduk: number | null; kunciKombinasi: string | null } | null> {
    const [row] = await exec
      .select({
        id: invProduk.id,
        entityId: invProduk.entityId,
        kodeProduk: invProduk.kodeProduk,
        nama: invProduk.nama,
        hargaJual: invProduk.hargaJual,
        beratGram: invProduk.beratGram,
        status: invProduk.status,
        deletedAt: invProduk.deletedAt,
        idInvProdukInduk: invProduk.idInvProdukInduk,
        kunciKombinasi: invProduk.kunciKombinasi,
      })
      .from(invProduk)
      .where(and(isNull(invProduk.deletedAt), eq(invProduk.id, id)))
      .limit(1);
    return row ?? null;
  }

  /** Pilihan produk INV hidup utk bentuk katalog (join + q; page manual). */
  async produkInvOpsi(exec: Db | Tx, query: unknown): Promise<Page<ProdukInvOpsi>> {
    const req = parsePage(query);
    const q = req.filters["q"] || undefined;
    const where = and(
      isNull(invProduk.deletedAt),
      eq(invProduk.status, "AKTIF"),
      q ? ilike(invProduk.nama, `%${q}%`) : undefined,
    );
    const rows = await exec
      .select({
        idInvProduk: invProduk.id,
        entityIdInv: invProduk.entityId,
        kodeProduk: invProduk.kodeProduk,
        nama: invProduk.nama,
        hargaJual: invProduk.hargaJual,
        beratGram: invProduk.beratGram,
        adalahIndukVarian: invProduk.adalahIndukVarian,
      })
      .from(invProduk)
      .where(where)
      .orderBy(asc(invProduk.nama))
      .limit(req.limit)
      .offset(req.offset);
    const opsi = rows.map((r) => ({ ...r, hargaJual: r.hargaJual != null ? Number(r.hargaJual) : null }));
    const [total] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invProduk)
      .where(where);
    return buildPage(opsi, total?.total ?? 0, req);
  }

  /** Produk INV hidup by ids (validasi checkout & berat M55). */
  async produkInvByIds(exec: Db | Tx, ids: number[]): Promise<Map<number, { hargaJual: string | null; beratGram: number | null; status: string; deletedAt: Date | null }>> {
    if (ids.length === 0) return new Map();
    const rows = await exec
      .select({
        id: invProduk.id,
        hargaJual: invProduk.hargaJual,
        beratGram: invProduk.beratGram,
        status: invProduk.status,
        deletedAt: invProduk.deletedAt,
      })
      .from(invProduk)
      .where(inArray(invProduk.id, ids));
    return new Map(rows.map((r) => [r.id, r]));
  }

  /** Slug katalog hidup dipakai baris lain? (ECOM-001). */
  async slugKatalogDipakai(exec: Db | Tx, slug: string, kecualiId: number | null): Promise<boolean> {
    const [row] = await exec
      .select({ id: ecomKatalogOnline.id })
      .from(ecomKatalogOnline)
      .where(
        and(
          isNull(ecomKatalogOnline.deletedAt),
          eq(ecomKatalogOnline.slug, slug),
          kecualiId != null ? sql`${ecomKatalogOnline.id} <> ${kecualiId}` : undefined,
        ),
      )
      .limit(1);
    return row != null;
  }

  /** Insert katalog (nilai dibangun service). */
  async insertKatalog(exec: Db | Tx, values: KatalogBaru): Promise<KatalogRow> {
    const [row] = await exec.insert(ecomKatalogOnline).values(values).returning();
    return row;
  }

  /** Update katalog by id. */
  async updateKatalog(exec: Db | Tx, id: number, set: KatalogUbahSet): Promise<KatalogRow> {
    const [row] = await exec
      .update(ecomKatalogOnline)
      .set(set)
      .where(and(isNull(ecomKatalogOnline.deletedAt), eq(ecomKatalogOnline.id, id)))
      .returning();
    if (!row) throw errTidakAdaData(`Katalog id ${id} tidak ditemukan.`);
    return row;
  }

  /** Soft-delete katalog (STD-02 — katalog tak pernah hard-delete). */
  async hapusKatalog(exec: Db | Tx, id: number, versionBaru: number): Promise<void> {
    await exec
      .update(ecomKatalogOnline)
      .set({ deletedAt: new Date(), version: versionBaru, updatedAt: new Date() })
      .where(and(isNull(ecomKatalogOnline.deletedAt), eq(ecomKatalogOnline.id, id)));
  }

  /* ================= MEDIA KATALOG ================= */

  /** Media hidup untuk beberapa katalog (urutan naik) + entity id berkas. */
  async mediaByKatalog(exec: Db | Tx, ids: number[]): Promise<Array<MediaRow & { fileEntityId: string | null }>> {
    if (ids.length === 0) return [];
    const rows = await exec
      .select({ m: ecomKatalogMedia, fileEntityId: coreFiles.entityId })
      .from(ecomKatalogMedia)
      .leftJoin(coreFiles, eq(coreFiles.id, ecomKatalogMedia.idCoreFiles))
      .where(and(isNull(ecomKatalogMedia.deletedAt), inArray(ecomKatalogMedia.idEcomKatalogOnline, ids)))
      .orderBy(asc(ecomKatalogMedia.urutan), asc(ecomKatalogMedia.id));
    return rows.map((r) => ({ ...r.m, fileEntityId: r.fileEntityId }));
  }

  /** Entity id core_files per id (utk URL media). */
  async entityIdFiles(exec: Db | Tx, ids: number[]): Promise<Map<number, string>> {
    if (ids.length === 0) return new Map();
    const rows = await exec
      .select({ id: coreFiles.id, entityId: coreFiles.entityId })
      .from(coreFiles)
      .where(inArray(coreFiles.id, ids));
    return new Map(rows.map((r) => [r.id, r.entityId]));
  }

  /** Tambah media katalog (urutan 0 = cover). */
  async insertMedia(exec: Db | Tx, values: typeof ecomKatalogMedia.$inferInsert): Promise<MediaRow> {
    const [row] = await exec.insert(ecomKatalogMedia).values(values).returning();
    return row;
  }

  /** Hapus media (soft-delete) by id katalog + id media. */
  async hapusMedia(exec: Db | Tx, idKatalog: number, idMedia: number): Promise<void> {
    await exec
      .update(ecomKatalogMedia)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          isNull(ecomKatalogMedia.deletedAt),
          eq(ecomKatalogMedia.idEcomKatalogOnline, idKatalog),
          eq(ecomKatalogMedia.id, idMedia),
        ),
      );
  }

  /** Sync cover katalog = media urutan terkecil (D-20; NULL bila kosong). */
  async syncCoverKatalog(exec: Db | Tx, idKatalog: number): Promise<void> {
    await exec.execute(sql`
      UPDATE ${ecomKatalogOnline} k
      SET id_core_files = (
        SELECT m.id_core_files FROM ${ecomKatalogMedia} m
        WHERE m.id_ecom_katalog_online = ${idKatalog} AND m.deleted_at IS NULL
        ORDER BY m.urutan ASC, m.id ASC LIMIT 1
      )
      WHERE k.id = ${idKatalog}
    `);
  }

  /* ================= READMODEL KATALOG (D-30) ================= */

  /** Tambah terjual_cache (Σ qty item pesanan valid) — panggil saat DIBAYAR. */
  async tambahTerjualCache(exec: Db | Tx, idKatalog: number, qty: number): Promise<void> {
    if (qty === 0) return;
    await exec.execute(sql`
      UPDATE ${ecomKatalogOnline} SET terjual_cache = terjual_cache + ${qty}
      WHERE id = ${idKatalog}
    `);
  }

  /** Kurangi terjual_cache (refund/pembatalan pesanan valid). */
  async kurangTerjualCache(exec: Db | Tx, idKatalog: number, qty: number): Promise<void> {
    if (qty === 0) return;
    await exec.execute(sql`
      UPDATE ${ecomKatalogOnline}
      SET terjual_cache = GREATEST(0, terjual_cache - ${qty})
      WHERE id = ${idKatalog}
    `);
  }

  /** Recompute rating/ulasan cache katalog dari review TAYANG (murni SQL). */
  async recomputeRatingCache(exec: Db | Tx, idKatalog: number): Promise<void> {
    await exec.execute(sql`
      UPDATE ${ecomKatalogOnline} k
      SET rating_rata_cache = agg.rata, ulasan_count_cache = agg.jumlah
      FROM (
        SELECT round(avg(r.rating)::numeric, 2) AS rata, count(*)::int AS jumlah
        FROM ecom_review r
        WHERE r.id_ecom_katalog_online = ${idKatalog}
          AND r.status = 'TAYANG' AND r.deleted_at IS NULL
      ) agg
      WHERE k.id = ${idKatalog}
    `);
  }

  /* ================= KUPON ================= */

  /** Daftar kupon admin (page; filter status/q). */
  async listKupon(exec: Db | Tx, query: unknown): Promise<Page<EcomKuponAdminView>> {
    const req = parsePage(query);
    const f = req.filters;
    const status = f["status"] || undefined;
    const q = f["q"] || undefined;
    const where = and(
      isNull(ecomKupon.deletedAt),
      status ? eq(ecomKupon.status, status as "DRAFT" | "AKTIF" | "NONAKTIF" | "HABIS_KUOTA" | "KADALUARSA") : undefined,
      q ? ilike(ecomKupon.kode, `%${q}%`) : undefined,
    );
    const rows = await exec
      .select({
        k: ecomKupon,
        terikatProduk: sql<string | null>`(
          SELECT kat.slug FROM ${ecomKatalogOnline} kat WHERE kat.id = ${ecomKupon.idEcomKatalogOnline}
        )`,
      })
      .from(ecomKupon)
      .where(where)
      .orderBy(desc(ecomKupon.createdAt))
      .limit(req.limit)
      .offset(req.offset);
    const [total] = await exec.select({ total: sql<number>`count(*)::int` }).from(ecomKupon).where(where);
    return buildPage(rows.map((r) => toKuponView(r.k, r.terikatProduk)), total?.total ?? 0, req);
  }

  /** Kupon hidup by id. */
  async kuponById(exec: Db | Tx, id: number): Promise<KuponRow | null> {
    const [row] = await exec
      .select()
      .from(ecomKupon)
      .where(and(isNull(ecomKupon.deletedAt), eq(ecomKupon.id, id)))
      .limit(1);
    return row ?? null;
  }

  /** Assert kupon hidup — 404 ECOM-003. */
  async assertKupon(exec: Db | Tx, id: number): Promise<KuponRow> {
    const row = await this.kuponById(exec, id);
    if (!row) throw errTidakAdaData(`Kupon id ${id} tidak ditemukan.`);
    return row;
  }

  /** Kupon hidup by KODE GLOBAL (uq_ecom_kupon_kode — BR01). */
  async kuponByKode(exec: Db | Tx, kode: string): Promise<KuponRow | null> {
    const [row] = await exec
      .select()
      .from(ecomKupon)
      .where(and(isNull(ecomKupon.deletedAt), eq(ecomKupon.kode, kode)))
      .limit(1);
    return row ?? null;
  }

  /** Kupon AKTIF ber-periode hari ini (periode_mulai ≤ hari ≤ periode_berakhir,
   * deleted_at null — promo publik AI tool/carousel). Kolom date mode string —
   * bandingkan `yyyy-mm-dd` (tanggalIso). */
  async listKuponAktif(exec: Db | Tx, now: Date): Promise<KuponRow[]> {
    const hari = tanggalIso(now);
    return exec
      .select()
      .from(ecomKupon)
      .where(
        and(
          isNull(ecomKupon.deletedAt),
          eq(ecomKupon.status, "AKTIF"),
          isNotNull(ecomKupon.periodeMulai),
          isNotNull(ecomKupon.periodeBerakhir),
          lte(ecomKupon.periodeMulai, hari),
          gte(ecomKupon.periodeBerakhir, hari),
        ),
      )
      .orderBy(asc(ecomKupon.periodeMulai), asc(ecomKupon.id));
  }

  /** Insert kupon (kode GLOBAL — race bentrok → ECOM-001). */
  async insertKupon(exec: Db | Tx, values: KuponBaru): Promise<KuponRow> {
    try {
      const [row] = await exec.insert(ecomKupon).values(values).returning();
      return row;
    } catch (e) {
      if (kodePg(e) === "23505") throw errUnik("kode kupon sudah dipakai (uq GLOBAL — ECOM-BR01).");
      throw e;
    }
  }

  /** Update kupon by id. */
  async updateKupon(exec: Db | Tx, id: number, set: KuponUbahSet): Promise<KuponRow> {
    const [row] = await exec
      .update(ecomKupon)
      .set(set)
      .where(and(isNull(ecomKupon.deletedAt), eq(ecomKupon.id, id)))
      .returning();
    if (!row) throw errTidakAdaData(`Kupon id ${id} tidak ditemukan.`);
    return row;
  }

  /**
   * Decrement kuota ATOMIK (STD-07) — sukses bila kuota masih tersedia
   * (atau tanpa batas); kembalikan true bila pengurangan terjadi.
   */
  async pakaiKuotaKupon(exec: Db | Tx, id: number): Promise<boolean> {
    const hasil = await exec.execute(sql`
      UPDATE ${ecomKupon}
      SET kuota_terpakai = kuota_terpakai + 1,
          status = CASE WHEN kuota_total IS NOT NULL AND kuota_terpakai + 1 >= kuota_total THEN 'HABIS_KUOTA' ELSE status END
      WHERE id = ${id} AND (kuota_total IS NULL OR kuota_terpakai < kuota_total)
    `);
    return readRowCount(hasil) > 0;
  }

  /** Kembalikan kuota kupon (refund/pembatalan pesanan yang memakai). */
  async kembalikanKuotaKupon(exec: Db | Tx, id: number): Promise<void> {
    await exec.execute(sql`
      UPDATE ${ecomKupon}
      SET kuota_terpakai = GREATEST(0, kuota_terpakai - 1),
          status = CASE WHEN status = 'HABIS_KUOTA' THEN 'AKTIF' ELSE status END
      WHERE id = ${id}
    `);
  }

  /** Pemakaian kupon per pemilik (member) — kuotaPerPelanggan check. */
  async hitungPemakaianKuponMember(exec: Db | Tx, idKupon: number, idEcomMember: number): Promise<number> {
    const [row] = await exec
      .select({ jumlah: sql<number>`count(*)::int` })
      .from(ecomPesananWeb)
      .where(
        and(
          isNull(ecomPesananWeb.deletedAt),
          eq(ecomPesananWeb.idEcomKupon, idKupon),
          eq(ecomPesananWeb.idEcomMember, idEcomMember),
        ),
      );
    return row?.jumlah ?? 0;
  }

  /* ================= FLASH SALE ================= */

  /** Daftar flash admin (page; filter status/q) + item. */
  async listFlash(exec: Db | Tx, query: unknown): Promise<Page<EcomFlashAdminView>> {
    const req = parsePage(query);
    const f = req.filters;
    const status = f["status"] || undefined;
    const q = f["q"] || undefined;
    const where = and(
      isNull(ecomFlashSale.deletedAt),
      status ? eq(ecomFlashSale.status, status as "DRAFT" | "TERJADWAL" | "BERJALAN" | "SELESAI" | "DIBATALKAN") : undefined,
      q ? ilike(ecomFlashSale.judul, `%${q}%`) : undefined,
    );
    const rows = await exec
      .select()
      .from(ecomFlashSale)
      .where(where)
      .orderBy(desc(ecomFlashSale.periodeMulai))
      .limit(req.limit)
      .offset(req.offset);
    const [total] = await exec.select({ total: sql<number>`count(*)::int` }).from(ecomFlashSale).where(where);
    const items = rows.length > 0 ? await this.itemFlashByFlash(exec, rows.map((r) => r.id)) : [];
    return buildPage(rows.map((r) => toFlashView(r, items.filter((i) => i.idEcomFlashSale === r.id))), total?.total ?? 0, req);
  }

  /** Flash hidup by id. */
  async flashById(exec: Db | Tx, id: number): Promise<FlashRow | null> {
    const [row] = await exec
      .select()
      .from(ecomFlashSale)
      .where(and(isNull(ecomFlashSale.deletedAt), eq(ecomFlashSale.id, id)))
      .limit(1);
    return row ?? null;
  }

  /** Assert flash hidup — 404 ECOM-003. */
  async assertFlash(exec: Db | Tx, id: number): Promise<FlashRow> {
    const row = await this.flashById(exec, id);
    if (!row) throw errTidakAdaData(`Kampanye flash id ${id} tidak ditemukan.`);
    return row;
  }

  /** Item flash beberapa kampanye + slug/judul katalog (view admin/publik). */
  async itemFlashByFlash(exec: Db | Tx, ids: number[]): Promise<Array<FlashItemRow & { slugKatalog: string | null; judulKatalog: string | null }>> {
    if (ids.length === 0) return [];
    const rows = await exec
      .select({
        i: ecomFlashSaleItem,
        slugKatalog: ecomKatalogOnline.slug,
        judulKatalog: ecomKatalogOnline.judul,
      })
      .from(ecomFlashSaleItem)
      .leftJoin(ecomKatalogOnline, eq(ecomKatalogOnline.id, ecomFlashSaleItem.idEcomKatalogOnline))
      .where(inArray(ecomFlashSaleItem.idEcomFlashSale, ids));
    return rows.map((r) => ({ ...r.i, slugKatalog: r.slugKatalog, judulKatalog: r.judulKatalog }));
  }

  /** Insert flash + items (nilai dibangun service; id flash diisi repo). */
  async insertFlash(
    exec: Db | Tx,
    values: FlashBaru,
    items: Array<{ idEcomKatalogOnline: number; hargaFlash: string; kuota: number }>,
  ): Promise<FlashRow> {
    const [row] = await exec.insert(ecomFlashSale).values(values).returning();
    if (items.length > 0) {
      await exec.insert(ecomFlashSaleItem).values(items.map((i) => ({ ...i, idEcomFlashSale: row.id })));
    }
    return row;
  }

  /** Update flash header by id. */
  async updateFlash(exec: Db | Tx, id: number, set: FlashUbahSet): Promise<FlashRow> {
    const [row] = await exec
      .update(ecomFlashSale)
      .set(set)
      .where(and(isNull(ecomFlashSale.deletedAt), eq(ecomFlashSale.id, id)))
      .returning();
    if (!row) throw errTidakAdaData(`Kampanye flash id ${id} tidak ditemukan.`);
    return row;
  }

  /** Ganti item flash (DELETE-INSERT LINE — bentuk ulang kampanye DRAFT). */
  async gantiItemFlash(
    exec: Db | Tx,
    idFlash: number,
    items: Array<{ idEcomKatalogOnline: number; hargaFlash: string; kuota: number }>,
  ): Promise<void> {
    await exec.delete(ecomFlashSaleItem).where(eq(ecomFlashSaleItem.idEcomFlashSale, idFlash));
    if (items.length > 0) {
      await exec.insert(ecomFlashSaleItem).values(items.map((i) => ({ ...i, idEcomFlashSale: idFlash })));
    }
  }

  /**
   * Kampanye aktif (BERJALAN, belum berakhir) yang memuat katalog-katalog —
   * harga flash render/checkout (ECOM-BR15; overlap → CFG-ECOM-08 app-side:
   * harga flash terkecil menang).
   */
  async flashAktifUntukKatalog(exec: Db | Tx, idKatalogs: number[], sekarang: Date): Promise<Map<number, { idFlash: number; nomor: string; hargaFlash: number; kuota: number; terpakai: number }>> {
    const hasil = new Map<number, { idFlash: number; nomor: string; hargaFlash: number; kuota: number; terpakai: number }>();
    if (idKatalogs.length === 0) return hasil;
    const rows = await exec
      .select({
        idKatalog: ecomFlashSaleItem.idEcomKatalogOnline,
        hargaFlash: ecomFlashSaleItem.hargaFlash,
        kuota: ecomFlashSaleItem.kuota,
        terpakai: ecomFlashSaleItem.terpakai,
        idFlash: ecomFlashSale.id,
        nomor: ecomFlashSale.nomor,
      })
      .from(ecomFlashSaleItem)
      .innerJoin(ecomFlashSale, eq(ecomFlashSale.id, ecomFlashSaleItem.idEcomFlashSale))
      .where(
        and(
          isNull(ecomFlashSale.deletedAt),
          eq(ecomFlashSale.status, "BERJALAN"),
          sql`${ecomFlashSale.periodeMulai} <= ${sekarang}`,
          sql`${ecomFlashSale.periodeBerakhir} > ${sekarang}`,
          inArray(ecomFlashSaleItem.idEcomKatalogOnline, idKatalogs),
          sql`${ecomFlashSaleItem.terpakai} < ${ecomFlashSaleItem.kuota}`,
        ),
      );
    for (const r of rows) {
      const harga = Number(r.hargaFlash);
      const ada = hasil.get(r.idKatalog);
      // Overlap kampanye — harga flash TERKECIL menang (CFG-ECOM-08).
      if (ada == null || harga < ada.hargaFlash) {
        hasil.set(r.idKatalog, { idFlash: r.idFlash, nomor: r.nomor, hargaFlash: harga, kuota: r.kuota, terpakai: r.terpakai });
      }
    }
    return hasil;
  }

  /**
   * Decrement kuota flash ATOMIK saat pesanan dibayar (STD-07/BR15) —
   * sukses bila kuota masih sisa; 422 ECOM-028 oleh service bila gagal.
   */
  async pakaiKuotaFlash(exec: Db | Tx, idFlash: number, idKatalog: number): Promise<boolean> {
    const hasil = await exec.execute(sql`
      UPDATE ${ecomFlashSaleItem}
      SET terpakai = terpakai + 1
      WHERE id_ecom_flash_sale = ${idFlash} AND id_ecom_katalog_online = ${idKatalog}
        AND terpakai < kuota
    `);
    return readRowCount(hasil) > 0;
  }

  /** Kembalikan kuota flash (refund/pembatalan pesanan flash — BR15). */
  async kembalikanKuotaFlash(exec: Db | Tx, idFlash: number, idKatalog: number, qty: number): Promise<void> {
    await exec.execute(sql`
      UPDATE ${ecomFlashSaleItem}
      SET terpakai = GREATEST(0, terpakai - ${qty})
      WHERE id_ecom_flash_sale = ${idFlash} AND id_ecom_katalog_online = ${idKatalog}
    `);
  }

  /* ================= SWEEP FLASH (D-14) ================= */

  /** Terapkan status sweep kampanye: TERJADWAL→BERJALAN, BERJALAN→SELESAI. */
  async sweepFlash(exec: Db | Tx, sekarang: Date): Promise<{ mulai: number; selesai: number }> {
    const mulaiRows = await exec
      .select({ id: ecomFlashSale.id })
      .from(ecomFlashSale)
      .where(and(isNull(ecomFlashSale.deletedAt), eq(ecomFlashSale.status, "TERJADWAL"), lte(ecomFlashSale.periodeMulai, sekarang)))
      .limit(50);
    for (const f of mulaiRows) {
      await exec.update(ecomFlashSale).set({ status: "BERJALAN", updatedAt: sekarang }).where(eq(ecomFlashSale.id, f.id));
    }
    const berakhirRows = await exec
      .select({ id: ecomFlashSale.id })
      .from(ecomFlashSale)
      .where(and(isNull(ecomFlashSale.deletedAt), eq(ecomFlashSale.status, "BERJALAN"), lte(ecomFlashSale.periodeBerakhir, sekarang)))
      .limit(50);
    for (const f of berakhirRows) {
      await exec.update(ecomFlashSale).set({ status: "SELESAI", updatedAt: sekarang }).where(eq(ecomFlashSale.id, f.id));
    }
    return { mulai: mulaiRows.length, selesai: berakhirRows.length };
  }

  /* ================= BANNER ================= */

  /** Daftar banner admin (page; filter posisi/status/q). */
  async listBanner(exec: Db | Tx, query: unknown): Promise<Page<EcomBannerAdminView>> {
    const req = parsePage(query);
    const f = req.filters;
    const status = f["status"] || undefined;
    const posisi = f["posisi"] || undefined;
    const q = f["q"] || undefined;
    const where = and(
      isNull(ecomBanner.deletedAt),
      status ? eq(ecomBanner.status, status as "AKTIF" | "NONAKTIF") : undefined,
      posisi ? eq(ecomBanner.posisi, posisi as "HERO" | "STRIP" | "KATEGORI") : undefined,
      q ? ilike(ecomBanner.judul, `%${q}%`) : undefined,
    );
    const rows = await exec
      .select({ b: ecomBanner, fileEntityId: coreFiles.entityId })
      .from(ecomBanner)
      .leftJoin(coreFiles, eq(coreFiles.id, ecomBanner.idCoreFiles))
      .where(where)
      .orderBy(asc(ecomBanner.posisi), asc(ecomBanner.urutan))
      .limit(req.limit)
      .offset(req.offset);
    const [total] = await exec.select({ total: sql<number>`count(*)::int` }).from(ecomBanner).where(where);
    return buildPage(rows.map((r) => toBannerView(r.b, r.fileEntityId)), total?.total ?? 0, req);
  }

  /** Banner hidup by id. */
  async bannerById(exec: Db | Tx, id: number): Promise<BannerRow | null> {
    const [row] = await exec
      .select()
      .from(ecomBanner)
      .where(and(isNull(ecomBanner.deletedAt), eq(ecomBanner.id, id)))
      .limit(1);
    return row ?? null;
  }

  /** Assert banner hidup — 404 ECOM-003. */
  async assertBanner(exec: Db | Tx, id: number): Promise<BannerRow> {
    const row = await this.bannerById(exec, id);
    if (!row) throw errTidakAdaData(`Banner id ${id} tidak ditemukan.`);
    return row;
  }

  /** Urutan berikutnya utk posisi (max hidup + 1; 0 bila posisi masih kosong). */
  async nextUrutanBanner(exec: Db | Tx, posisi: BannerRow["posisi"]): Promise<number> {
    const [row] = await exec
      .select({ max: sql<number>`coalesce(max(${ecomBanner.urutan}), -1)::int` })
      .from(ecomBanner)
      .where(and(isNull(ecomBanner.deletedAt), eq(ecomBanner.posisi, posisi)));
    return (row?.max ?? -1) + 1;
  }

  /** Insert banner (nilai dibangun service). */
  async insertBanner(exec: Db | Tx, values: BannerBaru): Promise<BannerRow> {
    try {
      const [row] = await exec.insert(ecomBanner).values(values).returning();
      return row;
    } catch (e) {
      // Hanya pelanggaran uq yang dipetakan ECOM-001 — error lain (mis. FK
      // id_core_files) diteruskan apa adanya agar tidak salah label.
      if ((e as { code?: string })?.code === "23505") {
        throw errUnik("urutan banner pada posisi itu bentrok (uq posisi+urutan hidup — ECOM-001).");
      }
      throw e;
    }
  }

  /** Update banner by id. */
  async updateBanner(exec: Db | Tx, id: number, set: BannerUbahSet): Promise<BannerRow> {
    const [row] = await exec
      .update(ecomBanner)
      .set(set)
      .where(and(isNull(ecomBanner.deletedAt), eq(ecomBanner.id, id)))
      .returning();
    if (!row) throw errTidakAdaData(`Banner id ${id} tidak ditemukan.`);
    return row;
  }

  /** Soft-delete banner (STD-02). */
  async hapusBanner(exec: Db | Tx, id: number, versionBaru: number): Promise<void> {
    await exec
      .update(ecomBanner)
      .set({ deletedAt: new Date(), version: versionBaru, updatedAt: new Date() })
      .where(and(isNull(ecomBanner.deletedAt), eq(ecomBanner.id, id)));
  }

  /**
   * Gudang ASAL KIRIM by id (keputusan pemilik 2026-11-19 — asal kirim web =
   * gudang pemenuhan `ECOM_ID_INV_GUDANG`, bukan env JSON): baris AKTIF hidup
   * + kode pos dari rantai wilayah CORE gudang (core_kelurahan.kode_pos —
   * read-only, pola join inv_produk). NULL = tidak ada/tidak AKTIF/gudang
   * tanpa wilayah (caller menolak berkode — booking M58 & hitung F05).
   */
  async gudangAsalKirim(
    exec: Db | Tx,
    id: number,
  ): Promise<{
    id: number;
    nama: string;
    alamat: string | null;
    idCoreKelurahan: number | null;
    kodePos: string | null;
    latitude: string | null;
    longitude: string | null;
  } | null> {
    const [row] = await exec
      .select({
        id: invGudang.id,
        nama: invGudang.nama,
        alamat: invGudang.alamat,
        idCoreKelurahan: invGudang.idCoreKelurahan,
        kodePos: coreKelurahan.kodePos,
        latitude: invGudang.latitude,
        longitude: invGudang.longitude,
      })
      .from(invGudang)
      .leftJoin(
        coreKelurahan,
        and(eq(coreKelurahan.id, invGudang.idCoreKelurahan), isNull(coreKelurahan.deletedAt)),
      )
      .where(and(isNull(invGudang.deletedAt), eq(invGudang.id, id), eq(invGudang.status, "AKTIF")));
    return row ?? null;
  }
}

/* ------------------------------------------------------------------ */
/* Helper lokal                                                        */
/* ------------------------------------------------------------------ */

/** Parse query page manual (tanpa PageRequest class — konvensi §6 serupa). */
function parsePage(query: unknown): { page: number; limit: number; offset: number; filters: Record<string, string> } {
  const q = (query ?? {}) as Record<string, unknown>;
  const page = Math.max(1, Number(q.page ?? 1) || 1);
  const limitRaw = Number(q.limit ?? 20);
  const limit = Math.min(200, Math.max(1, Number.isFinite(limitRaw) ? limitRaw : 20));
  const filters: Record<string, string> = {};
  for (const [k, v] of Object.entries(q)) {
    const m = k.match(/^filter\[(.+)\]$/);
    if (m && v != null && typeof v === "string") filters[m[1]] = v;
    else if (["q", "status", "kategori", "posisi", "search"].includes(k) && typeof v === "string") filters[k] = v;
  }
  return { page, limit, offset: (page - 1) * limit, filters };
}

/** Kode error PG dari error drizzle (pola shared/views). */
function kodePg(err: unknown): string {
  return (err as { code?: string })?.code ?? (err as { cause?: { code?: string } })?.cause?.code ?? "";
}

/** RowCount hasil execute drizzle (pg Node result atau drizzle). */
function readRowCount(hasil: unknown): number {
  const h = hasil as { rowCount?: number; rows?: unknown[]; affectedRows?: number };
  return h?.rowCount ?? h?.affectedRows ?? (Array.isArray(h?.rows) ? h.rows.length : 0);
}
