/**
 * GudangRepository — SATU-SATUNYA pengguna schema Drizzle fitur GUDANG
 * (INV-F02; tabel `inv_gudang` + read `inv_lokasi_stok` untuk guard hapus +
 * rantai wilayah CORE `core_kelurahan`/`core_kecamatan`/`core_kota`/
 * `core_provinsi` — ddl/48, 3NF tanpa salinan nama; mirror
 * `core/database/schema/{inv,core}`) + mapping BARIS → VIEW (kontrak VIEW =
 * `@nexierp/schemas` — GudangView).
 *
 * Query dipindah VERBATIM dari `master/gudang.service.ts` (gelombang 2
 * refactor modul inv; `rantaiSelectColumns`, tipe baris rantai, dan mapper toView
 * ikut ke sini). Semua method menerima executor `Db | Tx` — pemanggil
 * (service) meneruskan `tx` transaksi bisnis yang sama atau `this.db` untuk
 * baca non-transaksi. Nilai INSERT/UPDATE dibangun service — query & row→View
 * di sini. DATA-SCOPE (evaluator core/rbac) & keputusan error (404
 * tersembunyi via `errGudangTersembunyi` di domain/errors) tetap di service —
 * repo hanya menerima keputusan cakupan terjemahan `CakupanStorages`.
 */
import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  eq,
  getTableColumns,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from "drizzle-orm";

import {
  buildPage,
  DomainError,
  drizzlePageBounds,
  PageRequest,
  type Page,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import {
  coreKecamatan,
  coreKelurahan,
  coreKota,
  coreProvinsi,
} from "@/core/database/schema/core";
import { invGudang, invLokasiStok } from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import { KODE_ERROR_INV, type GudangView } from "@nexierp/schemas";

import { isoRequired } from "@/modules/inv/shared/inv.views";

/** Baris mentah inv_gudang (dipakai service via type import). */
export type GudangRow = typeof invGudang.$inferSelect;
/** Nilai insert inv_gudang (dibangun service — koordinat sudah berbentuk string). */
export type GudangBaru = typeof invGudang.$inferInsert;
/** Nilai update inv_gudang (dibangun service — set parsial). */
export type GudangUbahSet = Partial<typeof invGudang.$inferInsert>;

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

/** Baris gudang + rantai wilayah hasil LEFT JOIN master CORE (semua nullable —
 * baris tetap selamat bila master wilayah lunak-dihapus; nama tampil "—"). */
export type GudangRantaiRow = GudangRow & {
  idCoreKecamatan: number | null;
  idCoreKota: number | null;
  idCoreProvinsi: number | null;
  kelurahanNama: string | null;
  kecamatanNama: string | null;
  kotaNama: string | null;
  provinsiNama: string | null;
  kodePos: string | null;
};

/** Select gabungan gudang + rantai wilayah (kondisi hidup di ON-join, bukan
 * WHERE — baris gudang TIDAK gugur saat master wilayah deleted_at terisi). */
const rantaiSelectColumns = {
  ...getTableColumns(invGudang),
  idCoreKecamatan: coreKecamatan.id,
  idCoreKota: coreKota.id,
  idCoreProvinsi: coreProvinsi.id,
  kelurahanNama: coreKelurahan.nama,
  kecamatanNama: coreKecamatan.nama,
  kotaNama: coreKota.nama,
  provinsiNama: coreProvinsi.nama,
  kodePos: coreKelurahan.kodePos,
};

/** Mapper baris rantai → GudangView (numeric PG → number; nama rantai null →
 * view wilayah null). */
export function toGudangView(row: GudangRantaiRow): GudangView {
  const wilayahLengkap =
    row.idCoreKelurahan != null &&
    row.kelurahanNama != null &&
    row.kecamatanNama != null &&
    row.kotaNama != null &&
    row.provinsiNama != null;
  return {
    id: row.id,
    kode: row.kode,
    nama: row.nama,
    kodeSatuan: row.kodeSatuan,
    alamat: row.alamat,
    idCoreKelurahan: row.idCoreKelurahan,
    wilayah: wilayahLengkap
      ? {
          idKelurahan: row.idCoreKelurahan!,
          idKecamatan: row.idCoreKecamatan!,
          idKota: row.idCoreKota!,
          idProvinsi: row.idCoreProvinsi!,
          kelurahanNama: row.kelurahanNama!,
          kecamatanNama: row.kecamatanNama!,
          kotaNama: row.kotaNama!,
          provinsiNama: row.provinsiNama!,
          kodePos: row.kodePos,
        }
      : null,
    latitude: row.latitude != null ? Number(row.latitude) : null,
    longitude: row.longitude != null ? Number(row.longitude) : null,
    status: row.status,
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

@Injectable()
export class GudangRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /**
   * Daftar gudang paged rantai wilayah — filter status/search; cakupan
   * 'storages' aktor diterjemahkan service (DENY_ALL → halaman kosong;
   * DAFTAR → inArray whitelist id; SEMUA → tanpa predicate).
   */
  async list(exec: Db | Tx, query: unknown, cakupan: CakupanStorages): Promise<Page<GudangView>> {
    const req = PageRequest.fromQuery(query);
    const search = req.filters["search"] || undefined;
    const status = req.filters["status"] || undefined;
    // Cakupan gudang aktor (dimensi 'storages') — DENY_ALL → halaman kosong;
    // DAFTAR → inArray whitelist id gudang; SEMUA → tanpa predicate.
    if (cakupan.mode === "DENY_ALL") return buildPage<GudangView>([], 0, req);
    const where = and(
      isNull(invGudang.deletedAt),
      status
        ? eq(invGudang.status, status as (typeof invGudang.status.enumValues)[number])
        : undefined,
      search
        ? or(ilike(invGudang.kode, `%${search}%`), ilike(invGudang.nama, `%${search}%`))
        : undefined,
      cakupan.mode === "DAFTAR" ? inArray(invGudang.id, cakupan.ids!) : undefined,
    );
    const bounds = drizzlePageBounds(req, { kode: invGudang.kode, nama: invGudang.nama, createdAt: invGudang.createdAt, updatedAt: invGudang.updatedAt });
    const rows = await exec
      .select(rantaiSelectColumns)
      .from(invGudang)
      .leftJoin(coreKelurahan, and(
        eq(coreKelurahan.id, invGudang.idCoreKelurahan),
        isNull(coreKelurahan.deletedAt),
      ))
      .leftJoin(coreKecamatan, and(
        eq(coreKecamatan.id, coreKelurahan.idCoreKecamatan),
        isNull(coreKecamatan.deletedAt),
      ))
      .leftJoin(coreKota, and(
        eq(coreKota.id, coreKecamatan.idCoreKota),
        isNull(coreKota.deletedAt),
      ))
      .leftJoin(coreProvinsi, and(
        eq(coreProvinsi.id, coreKota.idCoreProvinsi),
        isNull(coreProvinsi.deletedAt),
      ))
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(invGudang.kode)]))
      .limit(bounds.limit)
      .offset(bounds.offset);
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invGudang)
      .where(where);
    return buildPage<GudangView>(rows.map((r) => toGudangView(r as GudangRantaiRow)), totals?.total ?? 0, req);
  }

  /* -------------------------------------------------------------- */
  /* Guard baris (fail berkode — dipakai service sebelum mutasi)      */
  /* -------------------------------------------------------------- */

  /** Baris rantai satu gudang (post-mutasi read dalam transaksi yang sama). */
  async rantaiById(exec: Db | Tx, id: number): Promise<GudangRantaiRow | null> {
    const [row] = await exec
      .select(rantaiSelectColumns)
      .from(invGudang)
      .leftJoin(coreKelurahan, and(
        eq(coreKelurahan.id, invGudang.idCoreKelurahan),
        isNull(coreKelurahan.deletedAt),
      ))
      .leftJoin(coreKecamatan, and(
        eq(coreKecamatan.id, coreKelurahan.idCoreKecamatan),
        isNull(coreKecamatan.deletedAt),
      ))
      .leftJoin(coreKota, and(
        eq(coreKota.id, coreKecamatan.idCoreKota),
        isNull(coreKota.deletedAt),
      ))
      .leftJoin(coreProvinsi, and(
        eq(coreProvinsi.id, coreKota.idCoreProvinsi),
        isNull(coreProvinsi.deletedAt),
      ))
      .where(eq(invGudang.id, id))
      .limit(1);
    return (row as GudangRantaiRow) ?? null;
  }

  /** Gudang by id + rantai wilayah — 404 INV-018 bila absen/lunak-dihapus. */
  async assertAda(exec: Db | Tx, id: number): Promise<GudangRantaiRow> {
    const row = await this.rantaiById(exec, id);
    if (!row || row.deletedAt != null) {
      throw DomainError.notFound(
        `Gudang id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /** Kode gudang sudah dipakai (uq global)? — null bila bebas. */
  async cariDupeKode(exec: Db | Tx, kode: string): Promise<{ id: number } | null> {
    const [dupe] = await exec
      .select({ id: invGudang.id })
      .from(invGudang)
      .where(eq(invGudang.kode, kode))
      .limit(1);
    return dupe ?? null;
  }

  /** Kelurahan CORE hidup by id — null bila absen/lunak-dihapus (SOFT-DELETE-
   * AWARE; FK RESTRICT hanya menegakkan hard delete). */
  async cariKelurahanHidup(
    exec: Db | Tx,
    idKelurahan: number,
  ): Promise<{ id: number } | null> {
    const [row] = await exec
      .select({ id: coreKelurahan.id })
      .from(coreKelurahan)
      .where(and(eq(coreKelurahan.id, idKelurahan), isNull(coreKelurahan.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  /** Jumlah lokasi stok hidup dalam gudang (guard hapus INV-002). */
  async hitungLokasi(exec: Db | Tx, id: number): Promise<number> {
    const [lokasi] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invLokasiStok)
      .where(and(eq(invLokasiStok.idInvGudang, id), isNull(invLokasiStok.deletedAt)));
    return lokasi?.n ?? 0;
  }

  /* -------------------------------------------------------------- */
  /* Tulis                                                           */
  /* -------------------------------------------------------------- */

  /** Insert gudang baru → baris lengkap. */
  async insert(exec: Db | Tx, nilai: GudangBaru): Promise<GudangRow> {
    const [row] = await exec.insert(invGudang).values(nilai).returning();
    return row;
  }

  /**
   * Update gudang hidup — predicate version di WHERE (optimistic locking
   * atomik STD-07; konkuren yang kalah balapan → null → 409 INV-017 di
   * service). Set dibangun pemanggil.
   */
  async update(
    exec: Db | Tx,
    id: number,
    versiHarap: number,
    set: GudangUbahSet,
  ): Promise<GudangRow | null> {
    const [updated] = await exec
      .update(invGudang)
      .set(set)
      .where(
        and(
          eq(invGudang.id, id),
          isNull(invGudang.deletedAt),
          eq(invGudang.version, versiHarap),
        ),
      )
      .returning();
    return updated ?? null;
  }

  /** Hapus lunak — set (deletedAt/updatedAt) dibangun pemanggil. */
  async hapusLunak(exec: Db | Tx, id: number, set: GudangUbahSet): Promise<void> {
    await exec
      .update(invGudang)
      .set(set)
      .where(and(eq(invGudang.id, id), isNull(invGudang.deletedAt)));
  }
}
