/**
 * UnitKonversiRepository — SATU-SATUNYA pengguna schema Drizzle fitur
 * KONVERSI SATUAN (patch 05 — peta konversi antar unit satu kategori UOM,
 * pengganti rasio_ke_dasar inv_unit_ukur; tabel `inv_unit_konversi` + join
 * `inv_unit_ukur` dua sisi; mirror `core/database/schema/inv`) + mapping
 * BARIS → VIEW (kontrak VIEW = `@nexierp/schemas` — UnitKonversiView).
 *
 * Query dipindah VERBATIM dari `master/unit-konversi.service.ts` (gelombang 2
 * refactor modul inv; alias `unit_dari`/`unit_ke`, helper `orIlike`, dan
 * mapper toView ikut ke sini; muatRow + muatRowTx sumber = satu method di
 * sini karena query identik). Semua method menerima executor `Db | Tx` —
 * pemanggil (service) meneruskan `tx` transaksi bisnis yang sama atau
 * `this.db` untuk baca non-transaksi. Nilai INSERT/UPDATE dibangun service —
 * query & row→View di sini. Keputusan aturan D-34/D-35 (satu kategori UOM,
 * pasangan sudah terpakai) tetap di service — repo mengembalikan baris
 * mentah.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import {
  buildPage,
  DomainError,
  drizzlePageBounds,
  PageRequest,
  type Page,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { invUnitKonversi, invUnitUkur } from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import { KODE_ERROR_INV, type UnitKonversiView } from "@nexierp/schemas";

import { isoRequired } from "@/modules/inv/shared/inv.views";

/** Baris mentah inv_unit_konversi (dipakai service via type import). */
export type KonversiRow = typeof invUnitKonversi.$inferSelect;
/** Baris mentah inv_unit_ukur (kedua sisi pasangan — dipakai service). */
export type UnitRow = typeof invUnitUkur.$inferSelect;
/** Nilai insert inv_unit_konversi (dibangun service). */
export type KonversiBaru = typeof invUnitKonversi.$inferInsert;
/** Nilai update inv_unit_konversi (dibangun service — set parsial). */
export type KonversiUbahSet = Partial<typeof invUnitKonversi.$inferInsert>;

/** Hasil join konversi + kedua unit pasangan (muatRow). */
export type KonversiDenganUnit = {
  konversi: KonversiRow;
  dari: UnitRow;
  ke: UnitRow;
};

const unitDariRef = alias(invUnitUkur, "unit_dari");
const unitKeRef = alias(invUnitUkur, "unit_ke");

/** Select gabungan konversi + kedua unit (identik list & muatRow di sumber). */
const pilihKonversiColumns = { konversi: invUnitKonversi, dari: unitDariRef, ke: unitKeRef };

/** Mapper baris → UnitKonversiView. */
export function toKonversiView(row: KonversiRow, dari: UnitRow, ke: UnitRow): UnitKonversiView {
  return {
    id: row.id,
    idUnitDari: row.idUnitDari,
    kodeUnitDari: dari.kode,
    namaUnitDari: dari.nama,
    idUnitKe: row.idUnitKe,
    kodeUnitKe: ke.kode,
    namaUnitKe: ke.nama,
    faktor: Number(row.faktor),
    status: row.status,
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

@Injectable()
export class UnitKonversiRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /** Daftar konversi — paginated + filter status + search kode/nama unit. */
  async list(exec: Db | Tx, query: unknown): Promise<Page<UnitKonversiView>> {
    const req = PageRequest.fromQuery(query);
    const status = req.filters["status"] || undefined;
    const search = req.filters["search"] || undefined;

    const where = and(
      isNull(invUnitKonversi.deletedAt),
      status
        ? eq(
            invUnitKonversi.status,
            status as (typeof invUnitKonversi.status.enumValues)[number],
          )
        : undefined,
      search ? orIlike(search) : undefined,
    );

    const bounds = drizzlePageBounds(req, {
      dari: unitDariRef.kode,
      ke: unitKeRef.kode,
      createdAt: invUnitKonversi.createdAt,
      updatedAt: invUnitKonversi.updatedAt,
    });

    const rows = await exec
      .select(pilihKonversiColumns)
      .from(invUnitKonversi)
      .innerJoin(unitDariRef, eq(unitDariRef.id, invUnitKonversi.idUnitDari))
      .innerJoin(unitKeRef, eq(unitKeRef.id, invUnitKonversi.idUnitKe))
      .where(where)
      .orderBy(
        ...(bounds.orderBy.length > 0
          ? bounds.orderBy
          : [asc(unitDariRef.kode), asc(unitKeRef.kode)]),
      )
      .limit(bounds.limit)
      .offset(bounds.offset);

    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invUnitKonversi)
      .where(where);

    return buildPage<UnitKonversiView>(
      rows.map((r) => toKonversiView(r.konversi, r.dari, r.ke)),
      totals?.total ?? 0,
      req,
    );
  }

  /** Konversi hidup by id + kedua unit ter-join — null bila absen. */
  async muatRow(exec: Db | Tx, id: number): Promise<KonversiDenganUnit | null> {
    const [row] = await exec
      .select(pilihKonversiColumns)
      .from(invUnitKonversi)
      .innerJoin(unitDariRef, eq(unitDariRef.id, invUnitKonversi.idUnitDari))
      .innerJoin(unitKeRef, eq(unitKeRef.id, invUnitKonversi.idUnitKe))
      .where(and(eq(invUnitKonversi.id, id), isNull(invUnitKonversi.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  /* -------------------------------------------------------------- */
  /* Guard baris (fail berkode — dipakai service sebelum mutasi)      */
  /* -------------------------------------------------------------- */

  /** Unit wajib ada & hidup — 404 INV-018. */
  async assertUnit(exec: Db | Tx, id: number, sisi: string): Promise<UnitRow> {
    const [row] = await exec
      .select()
      .from(invUnitUkur)
      .where(and(eq(invUnitUkur.id, id), isNull(invUnitUkur.deletedAt)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Unit ${sisi} id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /**
   * Pasangan (dari→ke maupun balik ke→dari) sudah dipakai konversi hidup
   * lain? — null bila bebas (kecualiId lompat diri; keputusan D-34 di
   * service).
   */
  async cariPasanganTerpakai(
    exec: Db | Tx,
    idDari: number,
    idKe: number,
    kecualiId?: number,
  ): Promise<{ id: number } | null> {
    const [dupe] = await exec
      .select({ id: invUnitKonversi.id })
      .from(invUnitKonversi)
      .where(
        and(
          isNull(invUnitKonversi.deletedAt),
          kecualiId != null ? sql`${invUnitKonversi.id} <> ${kecualiId}` : undefined,
          or(
            and(eq(invUnitKonversi.idUnitDari, idDari), eq(invUnitKonversi.idUnitKe, idKe)),
            and(eq(invUnitKonversi.idUnitDari, idKe), eq(invUnitKonversi.idUnitKe, idDari)),
          ),
        ),
      )
      .limit(1);
    return dupe ?? null;
  }

  /* -------------------------------------------------------------- */
  /* Tulis                                                           */
  /* -------------------------------------------------------------- */

  /** Insert konversi baru → baris lengkap. */
  async insert(exec: Db | Tx, nilai: KonversiBaru): Promise<KonversiRow> {
    const [row] = await exec.insert(invUnitKonversi).values(nilai).returning();
    return row;
  }

  /**
   * Update konversi hidup — predicate version di WHERE (optimistic locking
   * atomik STD-07; konkuren yang kalah balapan → null → 409 INV-017 di
   * service). Set dibangun pemanggil.
   */
  async update(
    exec: Db | Tx,
    id: number,
    versiHarap: number,
    set: KonversiUbahSet,
  ): Promise<KonversiRow | null> {
    const [updated] = await exec
      .update(invUnitKonversi)
      .set(set)
      .where(
        and(
          eq(invUnitKonversi.id, id),
          isNull(invUnitKonversi.deletedAt),
          eq(invUnitKonversi.version, versiHarap),
        ),
      )
      .returning();
    return updated ?? null;
  }

  /** Hapus lunak — set (deletedAt/updatedAt) dibangun pemanggil. */
  async hapusLunak(exec: Db | Tx, id: number, set: KonversiUbahSet): Promise<void> {
    await exec
      .update(invUnitKonversi)
      .set(set)
      .where(and(eq(invUnitKonversi.id, id), isNull(invUnitKonversi.deletedAt)));
  }
}

/** Helper OR ilike kode/nama kedua sisi pasangan. */
function orIlike(q: string) {
  const p = `%${q}%`;
  return sql`(${unitDariRef.kode} ILIKE ${p} OR ${unitDariRef.nama} ILIKE ${p}
    OR ${unitKeRef.kode} ILIKE ${p} OR ${unitKeRef.nama} ILIKE ${p})`;
}
