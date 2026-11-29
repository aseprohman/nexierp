/**
 * AtributRepository — SATU-SATUNYA pengguna schema Drizzle fitur ATRIBUT
 * varian + NILAI ATRIBUT (patch 03) modul INV: `inv_atribut` (definisi
 * WARNA/UKURAN/GRAVIR — list paginated, guard kode unik, CRUD + optimistic
 * locking STD-07, soft delete), `inv_nilai_atribut` (nilai terkurasi per
 * atribut — partial unique di antara baris hidup, urut urutan, guard
 * duplikat & versi) dan junction `inv_produk_atribut` (guard hapus nilai
 * yang masih dipakai varian). Mapper BARIS → VIEW (`atributToView` +
 * `nilaiAtributToView`) ikut repo — kontrak VIEW = `@nexierp/schemas`
 * inv/views.ts.
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama atau `this.db` untuk baca non-transaksi
 * (assertAtribut/listNilaiByAtribut memakai `this.db` di sumber —
 * pertahankan saat memanggil). Nilai INSERT/UPDATE (kolom bisnis —
 * entityId, version +1, soft delete) dibangun service; repo terima
 * `$inferInsert`/set parsial. Query verbatim dari master/atribut.service.ts
 * — tanpa perubahan semantik.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, isNull, sql } from "drizzle-orm";

import {
  DomainError,
  buildPage,
  drizzlePageBounds,
  PageRequest,
  type Page,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { invAtribut, invNilaiAtribut, invProdukAtribut } from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import {
  KODE_ERROR_INV,
  type AtributView,
  type NilaiAtributView,
} from "@nexierp/schemas";

import { isoRequired } from "@/modules/inv/shared/inv.views";

/* ------------------------------------------------------------------ */
/* Tipe baris & input (dipakai service via type import)                */
/* ------------------------------------------------------------------ */

/** Baris mentah inv_atribut (definisi atribut varian). */
export type AtributRow = typeof invAtribut.$inferSelect;
/** Baris mentah inv_nilai_atribut (nilai terkurasi). */
export type NilaiRow = typeof invNilaiAtribut.$inferSelect;
/** Nilai insert inv_atribut (entityId dibangun service). */
export type AtributBaru = typeof invAtribut.$inferInsert;
/** Nilai update inv_atribut (set parsial dibangun service — version +1 di sana). */
export type AtributUbahSet = Partial<typeof invAtribut.$inferInsert>;
/** Nilai insert inv_nilai_atribut (entityId dibangun service). */
export type NilaiBaru = typeof invNilaiAtribut.$inferInsert;
/** Nilai update inv_nilai_atribut (set parsial dibangun service). */
export type NilaiUbahSet = Partial<typeof invNilaiAtribut.$inferInsert>;

/* ------------------------------------------------------------------ */
/* Mapper baris → view                                                 */
/* ------------------------------------------------------------------ */

/** Mapper baris inv_atribut → AtributView (kunci cermin views.ts). */
export function atributToView(row: AtributRow): AtributView {
  return {
    id: row.id,
    kode: row.kode,
    nama: row.nama,
    tipeInput: row.tipeInput,
    status: row.status,
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

/** Mapper baris inv_nilai_atribut (+ baris atribut induk) → NilaiAtributView. */
export function nilaiAtributToView(row: NilaiRow, atribut: AtributRow): NilaiAtributView {
  return {
    id: row.id,
    idInvAtribut: row.idInvAtribut,
    kodeAtribut: atribut.kode,
    namaAtribut: atribut.nama,
    nilai: row.nilai,
    urutan: row.urutan,
    status: row.status,
    version: row.version,
  };
}

@Injectable()
export class AtributRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Atribut — baca                                                   */
  /* ================================================================ */

  /** Daftar atribut — paginated. */
  async list(exec: Db | Tx, query: unknown): Promise<Page<AtributView>> {
    const req = PageRequest.fromQuery(query);
    const bounds = drizzlePageBounds(req, {
      kode: invAtribut.kode,
      nama: invAtribut.nama,
      createdAt: invAtribut.createdAt,
      updatedAt: invAtribut.updatedAt,
    });
    const rows = await exec
      .select()
      .from(invAtribut)
      .where(isNull(invAtribut.deletedAt))
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(invAtribut.kode)]))
      .limit(bounds.limit)
      .offset(bounds.offset);
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invAtribut)
      .where(isNull(invAtribut.deletedAt));
    return buildPage<AtributView>(rows.map((r) => atributToView(r)), totals?.total ?? 0, req);
  }

  /** Atribut hidup wajib ada — fail 404 INV-018. */
  async assertAtribut(exec: Db | Tx, id: number): Promise<AtributRow> {
    const [row] = await exec
      .select()
      .from(invAtribut)
      .where(and(eq(invAtribut.id, id), isNull(invAtribut.deletedAt)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Atribut id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /** Atribut by kode (cek duplikat kode unik global) — null bila absen. */
  async cariByKode(exec: Db | Tx, kode: string): Promise<{ id: number } | null> {
    const [dupe] = await exec
      .select({ id: invAtribut.id })
      .from(invAtribut)
      .where(eq(invAtribut.kode, kode))
      .limit(1);
    return dupe ?? null;
  }

  /* ================================================================ */
  /* Atribut — tulis                                                  */
  /* ================================================================ */

  /** Insert atribut baru → baris lengkap (entityId/status dibangun service). */
  async insertAtribut(exec: Db | Tx, nilai: AtributBaru): Promise<AtributRow> {
    const [row] = await exec.insert(invAtribut).values(nilai).returning();
    return row;
  }

  /** Update atribut hidup by id + predicate version (STD-07) — set dibangun pemanggil. */
  async updateSetVersiHidup(
    exec: Db | Tx,
    id: number,
    set: AtributUbahSet,
    version: number,
  ): Promise<AtributRow | null> {
    const [updated] = await exec
      .update(invAtribut)
      .set(set)
      .where(
        and(
          eq(invAtribut.id, id),
          isNull(invAtribut.deletedAt),
          eq(invAtribut.version, version),
        ),
      )
      .returning();
    return updated ?? null;
  }

  /** Jumlah nilai terkurasi hidup satu atribut — guard hapus atribut. */
  async hitungNilaiHidup(exec: Db | Tx, idAtribut: number): Promise<number> {
    const [nilai] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invNilaiAtribut)
      .where(and(eq(invNilaiAtribut.idInvAtribut, idAtribut), isNull(invNilaiAtribut.deletedAt)));
    return nilai?.n ?? 0;
  }

  /** Hapus lunak atribut hidup by id — set (deletedAt/updatedAt) dibangun pemanggil. */
  async softDeleteHidupById(exec: Db | Tx, id: number, set: AtributUbahSet): Promise<void> {
    await exec
      .update(invAtribut)
      .set(set)
      .where(and(eq(invAtribut.id, id), isNull(invAtribut.deletedAt)));
  }

  /* ================================================================ */
  /* Nilai atribut — baca                                             */
  /* ================================================================ */

  /** Daftar nilai satu atribut hidup — urut urutan lalu nilai. */
  async listNilaiByAtribut(exec: Db | Tx, idAtribut: number): Promise<NilaiRow[]> {
    return exec
      .select()
      .from(invNilaiAtribut)
      .where(and(eq(invNilaiAtribut.idInvAtribut, idAtribut), isNull(invNilaiAtribut.deletedAt)))
      .orderBy(asc(invNilaiAtribut.urutan), asc(invNilaiAtribut.nilai));
  }

  /** Nilai atribut hidup by id — null bila absen. */
  async findNilaiHidupById(exec: Db | Tx, id: number): Promise<NilaiRow | null> {
    const [row] = await exec
      .select()
      .from(invNilaiAtribut)
      .where(and(eq(invNilaiAtribut.id, id), isNull(invNilaiAtribut.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  /** Duplikat (atribut, nilai) di antara baris hidup — null bila bebas. */
  async cariNilaiDuplikat(
    exec: Db | Tx,
    idAtribut: number,
    nilai: string,
  ): Promise<{ id: number } | null> {
    const [dupe] = await exec
      .select({ id: invNilaiAtribut.id })
      .from(invNilaiAtribut)
      .where(
        and(
          eq(invNilaiAtribut.idInvAtribut, idAtribut),
          eq(invNilaiAtribut.nilai, nilai),
          isNull(invNilaiAtribut.deletedAt),
        ),
      )
      .limit(1);
    return dupe ?? null;
  }

  /** Jumlah pemakaian nilai oleh varian (junction hidup) — guard hapus nilai. */
  async hitungPemakaianNilai(exec: Db | Tx, idNilai: number): Promise<number> {
    const [dipakai] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invProdukAtribut)
      .where(
        and(
          eq(invProdukAtribut.idInvNilaiAtribut, idNilai),
          isNull(invProdukAtribut.deletedAt),
        ),
      );
    return dipakai?.n ?? 0;
  }

  /* ================================================================ */
  /* Nilai atribut — tulis                                            */
  /* ================================================================ */

  /** Insert nilai atribut baru → baris lengkap (entityId/status dibangun service). */
  async insertNilai(exec: Db | Tx, nilai: NilaiBaru): Promise<NilaiRow> {
    const [row] = await exec.insert(invNilaiAtribut).values(nilai).returning();
    return row;
  }

  /** Update nilai atribut hidup by id + predicate version (STD-07) — set di pemanggil. */
  async updateNilaiSetVersiHidup(
    exec: Db | Tx,
    id: number,
    set: NilaiUbahSet,
    version: number,
  ): Promise<NilaiRow | null> {
    const [updated] = await exec
      .update(invNilaiAtribut)
      .set(set)
      .where(
        and(
          eq(invNilaiAtribut.id, id),
          isNull(invNilaiAtribut.deletedAt),
          eq(invNilaiAtribut.version, version),
        ),
      )
      .returning();
    return updated ?? null;
  }

  /** Hapus lunak nilai atribut hidup by id — set (deletedAt/updatedAt) di pemanggil. */
  async softDeleteNilaiHidupById(exec: Db | Tx, id: number, set: NilaiUbahSet): Promise<void> {
    await exec
      .update(invNilaiAtribut)
      .set(set)
      .where(and(eq(invNilaiAtribut.id, id), isNull(invNilaiAtribut.deletedAt)));
  }
}
