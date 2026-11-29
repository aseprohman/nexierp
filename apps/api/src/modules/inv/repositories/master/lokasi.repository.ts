/**
 * LokasiRepository — SATU-SATUNYA pengguna schema Drizzle fitur LOKASI STOK
 * (INV-F02 — node perhitungan stok; tabel `inv_lokasi_stok` + join
 * `inv_gudang` + read `inv_saldo_stok` untuk guard hapus INV-014; mirror
 * `core/database/schema/inv`) + mapping BARIS → VIEW (kontrak VIEW =
 * `@nexierp/schemas` — LokasiStokView).
 *
 * Query dipindah VERBATIM dari `master/lokasi.service.ts` (gelombang 2
 * refactor modul inv; alias `gudang_ref`/`lokasi_induk_ref` + mapper toView
 * ikut ke sini). Semua method menerima executor `Db | Tx` — pemanggil
 * (service) meneruskan `tx` transaksi bisnis yang sama atau `this.db` untuk
 * baca non-transaksi. Nilai INSERT/UPDATE dibangun service — query & row→View
 * di sini. DATA-SCOPE dimensi 'storages' (evaluator core/rbac) & keputusan
 * error (404 tersembunyi via `errLokasiTersembunyi` di domain/errors, 409
 * INV-021 pindah gudang, aturan INTERNAL wajib gudang INV-003) tetap di
 * service — repo hanya menerima keputusan cakupan terjemahan
 * `CakupanStorages` (predikat lokasi virtual SELALU tampil dibangun di sini).
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import {
  buildPage,
  drizzlePageBounds,
  PageRequest,
  type Page,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { invGudang, invLokasiStok, invSaldoStok } from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import { type LokasiStokView } from "@nexierp/schemas";

import { isoRequired } from "@/modules/inv/shared/inv.views";

/** Baris mentah inv_lokasi_stok (dipakai service via type import). */
export type LokasiRow = typeof invLokasiStok.$inferSelect;
/** Nilai insert inv_lokasi_stok (dibangun service). */
export type LokasiBaru = typeof invLokasiStok.$inferInsert;
/** Nilai update inv_lokasi_stok (dibangun service — set parsial). */
export type LokasiUbahSet = Partial<typeof invLokasiStok.$inferInsert>;

/**
 * Keputusan cakupan data dimensi 'storages' — struktur identik dengan
 * `DataScopeDecision` (evaluator core/rbac) tanpa repo mengimpor core/rbac;
 * service menerjemahkan hasil evaluator lalu meneruskannya.
 */
export type CakupanStorages = {
  mode: "SEMUA" | "DAFTAR" | "DENY_ALL";
  /** Whitelist id gudang — terisi bila mode DAFTAR. */
  ids?: number[];
};

/** Baris lokasi + nama gudang induk + nama lokasi induk (hasil muatDetail). */
export type LokasiDenganNama = {
  lokasi: LokasiRow;
  namaGudang: string | null;
  namaInduk: string | null;
};

const gudangRef = alias(invGudang, "gudang_ref");
const indukRef = alias(invLokasiStok, "lokasi_induk_ref");

/** Select gabungan lokasi + nama gudang + nama induk (identik di sumber). */
const pilihLokasiColumns = { lokasi: invLokasiStok, namaGudang: gudangRef.nama, namaInduk: indukRef.nama };

/** Mapper baris → LokasiStokView. */
export function toLokasiView(
  row: LokasiRow,
  namaGudang: string | null,
  namaInduk: string | null,
): LokasiStokView {
  return {
    id: row.id,
    kode: row.kode,
    nama: row.nama,
    jenis: row.jenis,
    idInvGudang: row.idInvGudang,
    namaGudang: namaGudang ?? null,
    idLokasiInduk: row.idLokasiInduk,
    namaInduk: namaInduk ?? null,
    status: row.status,
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

@Injectable()
export class LokasiRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /**
   * Daftar lokasi paged — filter jenis/idGudang/search; cakupan 'storages'
   * aktor diterjemahkan service: scope HANYA menyentuh lokasi INTERNAL
   * (DAFTAR → whitelist gudang; DENY_ALL → semua INTERNAL disembunyikan);
   * lokasi VIRTUAL (jenis != INTERNAL) SELALU tampil di semua mode.
   */
  async list(exec: Db | Tx, query: unknown, cakupan: CakupanStorages): Promise<Page<LokasiStokView>> {
    const req = PageRequest.fromQuery(query);
    const search = req.filters["search"] || undefined;
    const jenis = req.filters["jenis"] || undefined;
    const idGudang = req.filters["idGudang"] ? Number(req.filters["idGudang"]) : undefined;
    const cakupanLokasi =
      cakupan.mode === "DAFTAR"
        ? or(
            ne(invLokasiStok.jenis, "INTERNAL"),
            inArray(invLokasiStok.idInvGudang, cakupan.ids!),
          )
        : cakupan.mode === "DENY_ALL"
          ? ne(invLokasiStok.jenis, "INTERNAL")
          : undefined;
    const where = and(
      isNull(invLokasiStok.deletedAt),
      jenis
        ? eq(invLokasiStok.jenis, jenis as (typeof invLokasiStok.jenis.enumValues)[number])
        : undefined,
      idGudang ? eq(invLokasiStok.idInvGudang, idGudang) : undefined,
      search
        ? or(ilike(invLokasiStok.kode, `%${search}%`), ilike(invLokasiStok.nama, `%${search}%`))
        : undefined,
      cakupanLokasi,
    );
    const bounds = drizzlePageBounds(req, { kode: invLokasiStok.kode, nama: invLokasiStok.nama, createdAt: invLokasiStok.createdAt, updatedAt: invLokasiStok.updatedAt });
    const rows = await exec
      .select(pilihLokasiColumns)
      .from(invLokasiStok)
      .leftJoin(gudangRef, eq(gudangRef.id, invLokasiStok.idInvGudang))
      .leftJoin(indukRef, eq(indukRef.id, invLokasiStok.idLokasiInduk))
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(invLokasiStok.kode)]))
      .limit(bounds.limit)
      .offset(bounds.offset);
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invLokasiStok)
      .where(where);
    return buildPage<LokasiStokView>(
      rows.map((r) => toLokasiView(r.lokasi, r.namaGudang, r.namaInduk)),
      totals?.total ?? 0,
      req,
    );
  }

  /** Detail lokasi + nama gudang/induk — null bila absen/lunak-dihapus. */
  async muatDetail(exec: Db | Tx, id: number): Promise<LokasiDenganNama | null> {
    const [row] = await exec
      .select(pilihLokasiColumns)
      .from(invLokasiStok)
      .leftJoin(gudangRef, eq(gudangRef.id, invLokasiStok.idInvGudang))
      .leftJoin(indukRef, eq(indukRef.id, invLokasiStok.idLokasiInduk))
      .where(and(eq(invLokasiStok.id, id), isNull(invLokasiStok.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  /* -------------------------------------------------------------- */
  /* Guard baris & hitungan (keputusan konflik tetap di service)      */
  /* -------------------------------------------------------------- */

  /** Lokasi hidup by id (tanpa join) — null bila absen/lunak-dihapus. */
  async muatById(exec: Db | Tx, id: number): Promise<LokasiRow | null> {
    const [row] = await exec
      .select()
      .from(invLokasiStok)
      .where(and(eq(invLokasiStok.id, id), isNull(invLokasiStok.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  /** Kode lokasi sudah dipakai (uq global)? — null bila bebas. */
  async cariDupeKode(exec: Db | Tx, kode: string): Promise<{ id: number } | null> {
    const [dupe] = await exec
      .select({ id: invLokasiStok.id })
      .from(invLokasiStok)
      .where(eq(invLokasiStok.kode, kode))
      .limit(1);
    return dupe ?? null;
  }

  /** Total saldo on-hand lokasi (guard hapus INV-014 — saldo ≠ 0 ditolak). */
  async hitungSaldo(exec: Db | Tx, id: number): Promise<number> {
    const [saldo] = await exec
      .select({ n: sql<number>`COALESCE(SUM(${invSaldoStok.qtyOnHand}), 0)::int` })
      .from(invSaldoStok)
      .where(and(eq(invSaldoStok.idInvLokasiStok, id), isNull(invSaldoStok.deletedAt)));
    return saldo?.n ?? 0;
  }

  /* -------------------------------------------------------------- */
  /* Tulis                                                           */
  /* -------------------------------------------------------------- */

  /** Insert lokasi baru → baris lengkap. */
  async insert(exec: Db | Tx, nilai: LokasiBaru): Promise<LokasiRow> {
    const [row] = await exec.insert(invLokasiStok).values(nilai).returning();
    return row;
  }

  /**
   * Update lokasi hidup — predicate version di WHERE (optimistic locking
   * atomik STD-07; konkuren yang kalah balapan → null → 409 INV-017 di
   * service). Set dibangun pemanggil.
   */
  async update(
    exec: Db | Tx,
    id: number,
    versiHarap: number,
    set: LokasiUbahSet,
  ): Promise<LokasiRow | null> {
    const [updated] = await exec
      .update(invLokasiStok)
      .set(set)
      .where(
        and(
          eq(invLokasiStok.id, id),
          isNull(invLokasiStok.deletedAt),
          eq(invLokasiStok.version, versiHarap),
        ),
      )
      .returning();
    return updated ?? null;
  }

  /** Hapus lunak — set (deletedAt/updatedAt) dibangun pemanggil. */
  async hapusLunak(exec: Db | Tx, id: number, set: LokasiUbahSet): Promise<void> {
    await exec
      .update(invLokasiStok)
      .set(set)
      .where(and(eq(invLokasiStok.id, id), isNull(invLokasiStok.deletedAt)));
  }
}
