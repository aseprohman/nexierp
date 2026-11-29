/**
 * UnitRepository — SATU-SATUNYA pengguna schema Drizzle fitur UNIT UKUR
 * (INV-F01 — satuan hitung/UOM K-05; tabel `inv_unit_ukur` + read
 * `inv_produk`/`inv_gerakan_stok`/`inv_unit_konversi` untuk guard hapus;
 * mirror `core/database/schema/inv`) + mapping BARIS → VIEW (kontrak VIEW =
 * `@nexierp/schemas` — UnitUkurView).
 *
 * Query dipindah VERBATIM dari `master/unit.service.ts` (gelombang 2 refactor
 * modul inv; helper `orIlike` + mapper toView ikut ke sini). Semua method
 * menerima executor `Db | Tx` — pemanggil (service) meneruskan `tx` transaksi
 * bisnis yang sama atau `this.db` untuk baca non-transaksi. Nilai
 * INSERT/UPDATE (kolom bisnis) dibangun service — query & row→View di sini.
 * Keputusan konflik bisnis (versi bentrok, hapus diblokir, kode duplikat)
 * tetap di service — repo mengembalikan baris/hitungan mentah.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, isNull, or, sql } from "drizzle-orm";

import {
  buildPage,
  DomainError,
  drizzlePageBounds,
  PageRequest,
  type Page,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { invGerakanStok, invProduk, invUnitKonversi, invUnitUkur } from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import { KODE_ERROR_INV, type UnitUkurView } from "@nexierp/schemas";

import { isoRequired } from "@/modules/inv/shared/inv.views";

/** Baris mentah inv_unit_ukur (dipakai service via type import). */
export type UnitRow = typeof invUnitUkur.$inferSelect;
/** Nilai insert inv_unit_ukur (dibangun service). */
export type UnitBaru = typeof invUnitUkur.$inferInsert;
/** Nilai update inv_unit_ukur (dibangun service — set parsial). */
export type UnitUbahSet = Partial<typeof invUnitUkur.$inferInsert>;

/** Mapper baris → UnitUkurView. */
export function toUnitView(row: UnitRow): UnitUkurView {
  return {
    id: row.id,
    kode: row.kode,
    nama: row.nama,
    kategoriUom: row.kategoriUom,
    status: row.status,
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

@Injectable()
export class UnitRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /** Daftar unit — paginated + filter status + search kode/nama. */
  async list(exec: Db | Tx, query: unknown): Promise<Page<UnitUkurView>> {
    const req = PageRequest.fromQuery(query);
    const status = req.filters["status"] || undefined;
    const search = req.filters["search"] || undefined;

    const where = and(
      isNull(invUnitUkur.deletedAt),
      status
        ? eq(invUnitUkur.status, status as (typeof invUnitUkur.status.enumValues)[number])
        : undefined,
      search ? orIlike(search) : undefined,
    );

    const bounds = drizzlePageBounds(req, {
      kode: invUnitUkur.kode,
      nama: invUnitUkur.nama,
      created_at: invUnitUkur.createdAt,
      createdAt: invUnitUkur.createdAt,
      updatedAt: invUnitUkur.updatedAt,
    });

    const rows = await exec
      .select()
      .from(invUnitUkur)
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(invUnitUkur.kode)]))
      .limit(bounds.limit)
      .offset(bounds.offset);

    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invUnitUkur)
      .where(where);

    return buildPage<UnitUkurView>(rows.map((r) => toUnitView(r)), totals?.total ?? 0, req);
  }

  /* -------------------------------------------------------------- */
  /* Guard baris (fail berkode — dipakai service sebelum mutasi)      */
  /* -------------------------------------------------------------- */

  /** Unit hidup by id — 404 INV-018 bila tidak ada. */
  async assertAda(exec: Db | Tx, id: number): Promise<UnitRow> {
    const [row] = await exec
      .select()
      .from(invUnitUkur)
      .where(and(eq(invUnitUkur.id, id), isNull(invUnitUkur.deletedAt)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Unit id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /** Kode dipakai baris lain? — null bila bebas (kecualiId lompat diri). */
  async cariDupeKode(
    exec: Db | Tx,
    kode: string,
    kecualiId?: number,
  ): Promise<{ id: number } | null> {
    const [dupe] = await exec
      .select({ id: invUnitUkur.id })
      .from(invUnitUkur)
      .where(and(eq(invUnitUkur.kode, kode), kecualiId ? sql`${invUnitUkur.id} <> ${kecualiId}` : undefined))
      .limit(1);
    return dupe ?? null;
  }

  /** Jumlah produk hidup ber-unit ini (guard hapus INV-002). */
  async hitungProduk(exec: Db | Tx, id: number): Promise<number> {
    const [produk] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invProduk)
      .where(and(eq(invProduk.idInvUnitUkur, id), isNull(invProduk.deletedAt)));
    return produk?.n ?? 0;
  }

  /** Jumlah gerakan hidup ber-unit ini (guard hapus INV-002). */
  async hitungGerakan(exec: Db | Tx, id: number): Promise<number> {
    const [gerakan] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invGerakanStok)
      .where(and(eq(invGerakanStok.idInvUnitUkur, id), isNull(invGerakanStok.deletedAt)));
    return gerakan?.n ?? 0;
  }

  /** Jumlah konversi hidup yang menyentuh unit (dari ATAU ke — INV-002). */
  async hitungKonversi(exec: Db | Tx, id: number): Promise<number> {
    const [konversi] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invUnitKonversi)
      .where(
        and(
          isNull(invUnitKonversi.deletedAt),
          or(eq(invUnitKonversi.idUnitDari, id), eq(invUnitKonversi.idUnitKe, id)),
        ),
      );
    return konversi?.n ?? 0;
  }

  /* -------------------------------------------------------------- */
  /* Tulis                                                           */
  /* -------------------------------------------------------------- */

  /** Insert unit baru → baris lengkap. */
  async insert(exec: Db | Tx, nilai: UnitBaru): Promise<UnitRow> {
    const [row] = await exec.insert(invUnitUkur).values(nilai).returning();
    return row;
  }

  /**
   * Update unit hidup — predicate version di WHERE (optimistic locking
   * atomik STD-07; konkuren yang kalah balapan → null → 409 INV-017 di
   * service). Set dibangun pemanggil.
   */
  async update(
    exec: Db | Tx,
    id: number,
    versiHarap: number,
    set: UnitUbahSet,
  ): Promise<UnitRow | null> {
    const [updated] = await exec
      .update(invUnitUkur)
      .set(set)
      .where(
        and(
          eq(invUnitUkur.id, id),
          isNull(invUnitUkur.deletedAt),
          eq(invUnitUkur.version, versiHarap),
        ),
      )
      .returning();
    return updated ?? null;
  }

  /** Hapus lunak — set (deletedAt/updatedAt) dibangun pemanggil. */
  async hapusLunak(exec: Db | Tx, id: number, set: UnitUbahSet): Promise<void> {
    await exec
      .update(invUnitUkur)
      .set(set)
      .where(and(eq(invUnitUkur.id, id), isNull(invUnitUkur.deletedAt)));
  }
}

/** Helper OR ilike kode/nama — didefinisikan di bawah agar daftar where tetap rapi. */
function orIlike(q: string) {
  return sql`(${invUnitUkur.kode} ILIKE ${`%${q}%`} OR ${invUnitUkur.nama} ILIKE ${`%${q}%`})`;
}
