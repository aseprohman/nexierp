/**
 * KategoriRepository — SATU-SATUNYA pengguna schema Drizzle fitur KATEGORI
 * PRODUK (INV-F01 — master kebijakan stok & valuasi; tabel `inv_kategori_
 * produk` + read `inv_produk`/`inv_gerakan_stok` untuk penanda punya-mutasi;
 * mirror `core/database/schema/inv`) + mapping BARIS → VIEW (kontrak VIEW =
 * `@nexierp/schemas` — KategoriProdukView).
 *
 * Query dipindah VERBATIM dari `master/kategori.service.ts` (gelombang 2
 * refactor modul inv; alias self-join `induk` + mapper toView ikut ke sini).
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama atau `this.db` untuk baca non-transaksi.
 * Nilai INSERT/UPDATE (kolom bisnis) dibangun service — query & row→View di
 * sini. Keputusan konflik bisnis (versi bentrok, hapus diblokir, nama
 * duplikat, metode valuasi berubah) tetap di service — repo mengembalikan
 * baris/hitungan mentah.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, ilike, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import {
  buildPage,
  DomainError,
  drizzlePageBounds,
  PageRequest,
  type Page,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { invGerakanStok, invKategoriProduk, invProduk } from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import { KODE_ERROR_INV, type KategoriProdukView } from "@nexierp/schemas";

import { isoRequired } from "@/modules/inv/shared/inv.views";

/** Baris mentah inv_kategori_produk (dipakai service via type import). */
export type KategoriRow = typeof invKategoriProduk.$inferSelect;
/** Nilai insert inv_kategori_produk (dibangun service). */
export type KategoriBaru = typeof invKategoriProduk.$inferInsert;
/** Nilai update inv_kategori_produk (dibangun service — set parsial). */
export type KategoriUbahSet = Partial<typeof invKategoriProduk.$inferInsert>;

/** Alias self-join kategori induk (namaInduk di view). */
const induk = alias(invKategoriProduk, "induk");

/**
 * Select gabungan kategori + nama induk (alias) + penanda punya-mutasi
 * (EXISTS produk × gerakan stok) — dipakai list & detail (identik di sumber).
 */
const pilihKategoriColumns = {
  kategori: invKategoriProduk,
  namaInduk: induk.nama,
  punyaMutasi: sql<boolean>`EXISTS (
    SELECT 1 FROM inv_produk p
    JOIN inv_gerakan_stok g ON g.id_inv_produk = p.id
    WHERE p.id_inv_kategori_produk = ${invKategoriProduk.id}
      AND p.deleted_at IS NULL AND g.deleted_at IS NULL
  )`,
};

/** Mapper baris → KategoriProdukView (kunci cermin views.ts). */
export function toKategoriView(
  row: KategoriRow,
  namaInduk: string | null,
  punyaMutasi: boolean,
): KategoriProdukView {
  return {
    id: row.id,
    idKategoriInduk: row.idKategoriInduk,
    namaInduk: namaInduk ?? null,
    nama: row.nama,
    metodeValuasi: row.metodeValuasi,
    sistemValuasi: row.sistemValuasi,
    kebijakanPelacakan: row.kebijakanPelacakan,
    kebijakanKedaluwarsa: row.kebijakanKedaluwarsa,
    status: row.status,
    punyaMutasi,
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

@Injectable()
export class KategoriRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /** Daftar kategori — paginated + filter status + search nama. */
  async list(exec: Db | Tx, query: unknown): Promise<Page<KategoriProdukView>> {
    const req = PageRequest.fromQuery(query);
    const status = req.filters["status"] || undefined;
    const search = req.filters["search"] || undefined;

    const where = and(
      isNull(invKategoriProduk.deletedAt),
      status
        ? eq(
            invKategoriProduk.status,
            status as (typeof invKategoriProduk.status.enumValues)[number],
          )
        : undefined,
      search ? ilike(invKategoriProduk.nama, `%${search}%`) : undefined,
    );

    const bounds = drizzlePageBounds(req, {
      nama: invKategoriProduk.nama,
      created_at: invKategoriProduk.createdAt,
      createdAt: invKategoriProduk.createdAt,
      updatedAt: invKategoriProduk.updatedAt,
    });

    const rows = await exec
      .select(pilihKategoriColumns)
      .from(invKategoriProduk)
      .leftJoin(induk, eq(induk.id, invKategoriProduk.idKategoriInduk))
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(invKategoriProduk.nama)]))
      .limit(bounds.limit)
      .offset(bounds.offset);

    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invKategoriProduk)
      .where(where);

    const data = rows.map((r) => toKategoriView(r.kategori, r.namaInduk, r.punyaMutasi));
    return buildPage<KategoriProdukView>(data, totals?.total ?? 0, req);
  }

  /** Detail satu kategori (join induk + punya-mutasi) — null bila absen. */
  async muatDetail(exec: Db | Tx, id: number): Promise<KategoriProdukView | null> {
    const [row] = await exec
      .select(pilihKategoriColumns)
      .from(invKategoriProduk)
      .leftJoin(induk, eq(induk.id, invKategoriProduk.idKategoriInduk))
      .where(and(eq(invKategoriProduk.id, id), isNull(invKategoriProduk.deletedAt)))
      .limit(1);
    if (!row) return null;
    return toKategoriView(row.kategori, row.namaInduk, row.punyaMutasi);
  }

  /* -------------------------------------------------------------- */
  /* Guard baris (fail berkode — dipakai service sebelum mutasi)      */
  /* -------------------------------------------------------------- */

  /** Cari kategori hidup by id — 404 INV-018 bila tidak ada. */
  async assertAda(exec: Db | Tx, id: number): Promise<KategoriRow> {
    const [row] = await exec
      .select()
      .from(invKategoriProduk)
      .where(and(eq(invKategoriProduk.id, id), isNull(invKategoriProduk.deletedAt)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Kategori id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /** Nama dipakai kategori hidup lain? — null bila bebas (kecualiId lompat). */
  async cariDupeNama(
    exec: Db | Tx,
    nama: string,
    kecualiId?: number,
  ): Promise<{ id: number } | null> {
    const [dupe] = await exec
      .select({ id: invKategoriProduk.id })
      .from(invKategoriProduk)
      .where(
        and(
          eq(invKategoriProduk.nama, nama),
          isNull(invKategoriProduk.deletedAt),
          kecualiId ? sql`${invKategoriProduk.id} <> ${kecualiId}` : undefined,
        ),
      )
      .limit(1);
    return dupe ?? null;
  }

  /** Punya mutasi gerakan? (via produk kategori ini) */
  async adaMutasi(exec: Db | Tx, id: number): Promise<boolean> {
    const [row] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invGerakanStok)
      .innerJoin(invProduk, eq(invProduk.id, invGerakanStok.idInvProduk))
      .where(
        and(
          eq(invProduk.idInvKategoriProduk, id),
          isNull(invGerakanStok.deletedAt),
          isNull(invProduk.deletedAt),
        ),
      );
    return (row?.n ?? 0) > 0;
  }

  /** Jumlah kategori anak hidup (guard hapus INV-002). */
  async hitungAnak(exec: Db | Tx, id: number): Promise<number> {
    const [anak] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invKategoriProduk)
      .where(and(eq(invKategoriProduk.idKategoriInduk, id), isNull(invKategoriProduk.deletedAt)));
    return anak?.n ?? 0;
  }

  /** Jumlah produk hidup dalam kategori (guard hapus INV-002). */
  async hitungProduk(exec: Db | Tx, id: number): Promise<number> {
    const [produk] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invProduk)
      .where(and(eq(invProduk.idInvKategoriProduk, id), isNull(invProduk.deletedAt)));
    return produk?.n ?? 0;
  }

  /* -------------------------------------------------------------- */
  /* Tulis                                                           */
  /* -------------------------------------------------------------- */

  /** Insert kategori baru → baris lengkap. */
  async insert(exec: Db | Tx, nilai: KategoriBaru): Promise<KategoriRow> {
    const [row] = await exec.insert(invKategoriProduk).values(nilai).returning();
    return row;
  }

  /**
   * Update kategori hidup — predicate version di WHERE (optimistic locking
   * atomik STD-07; konkuren yang kalah balapan → null → 409 INV-017 di
   * service). Set dibangun pemanggil.
   */
  async update(
    exec: Db | Tx,
    id: number,
    versiHarap: number,
    set: KategoriUbahSet,
  ): Promise<KategoriRow | null> {
    const [updated] = await exec
      .update(invKategoriProduk)
      .set(set)
      .where(
        and(
          eq(invKategoriProduk.id, id),
          isNull(invKategoriProduk.deletedAt),
          eq(invKategoriProduk.version, versiHarap),
        ),
      )
      .returning();
    return updated ?? null;
  }

  /** Hapus lunak — set (deletedAt/updatedAt) dibangun pemanggil. */
  async hapusLunak(exec: Db | Tx, id: number, set: KategoriUbahSet): Promise<void> {
    await exec
      .update(invKategoriProduk)
      .set(set)
      .where(and(eq(invKategoriProduk.id, id), isNull(invKategoriProduk.deletedAt)));
  }
}
