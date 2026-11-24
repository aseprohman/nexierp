/**
 * WilayahRepository — SATU-SATUNYA pengguna schema Drizzle fitur WILAYAH
 * (lookup referensi wilayah Indonesia, READ-ONLY — tanpa mutasi apa pun;
 * referensi diisi seed) modul core.
 *
 * Mirror tabel MASTER `core_provinsi` → `core_kota` → `core_kecamatan` →
 * `core_kelurahan` (ddl/42-core-wilayah.sql; FK RESTRICT berjenjang;
 * kode_pos nullable ±0,29% desa pemekaran Papua). Kontrak VIEW =
 * `@nexierp/schemas` (core/wilayah.ts — wilayahProvinsiView/KotaView/
 * KecamatanView/KelurahanView/KelurahanLengkapView) — SATU sumber validasi
 * FE & BE (guard G4/G5/G8).
 *
 * Query dipindah VERBATIM dari `wilayah/wilayah.service.ts` (gelombang 2
 * refactor modul core). Konvensi (pola list purchasing/shipment):
 *   - query mentah → `PageRequest.fromQuery` (page/limit/sort/filter[...]);
 *   - SEMUA query `isNull(deletedAt)` (soft-delete disiplin);
 *   - COUNT terpisah + `buildPage` (meta pagination konvensi §6);
 *   - sort whitelist `SortColumnMap` — field tidak dikenal → 400 VAL-400;
 *     alias snake_case (`created_at`/`updated_at`) + camelCase map ke kolom
 *     drizzle yang sama;
 *   - search ILIKE `%q%` pada nama; nama induk via LEFT JOIN + coalesce
 *     (FK NOT NULL RESTRICT — baris induk pasti ada, coalesce hanya
 *     jaga-jaga bila induk ter-soft-delete lebih dulu);
 *   - lookup berjenjang WAJIB konteks induk (kosong → 400 VAL-400).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `this.db` untuk baca non-transaksi.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, ilike, isNull, sql, type AnyColumn } from "drizzle-orm";

import {
  buildPage,
  DomainError,
  drizzlePageBounds,
  PageRequest,
  type Page,
  type SortColumnMap,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import {
  coreKecamatan,
  coreKelurahan,
  coreKota,
  coreProvinsi,
} from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";
import {
  JENIS_KOTA,
  type JenisKota,
  type WilayahKecamatanView,
  type WilayahKelurahanLengkapView,
  type WilayahKelurahanView,
  type WilayahKotaView,
  type WilayahProvinsiView,
} from "@nexierp/schemas";

/** Whitelist sort seragam (nama/kode/waktu) — alias snake & camel satu kolom. */
function sortWilayah(t: {
  nama: AnyColumn;
  kode: AnyColumn;
  createdAt: AnyColumn;
  updatedAt: AnyColumn;
}): SortColumnMap {
  return {
    nama: t.nama,
    kode: t.kode,
    created_at: t.createdAt,
    createdAt: t.createdAt,
    updated_at: t.updatedAt,
    updatedAt: t.updatedAt,
  };
}

const PROVINSI_SORT = sortWilayah(coreProvinsi);
const KOTA_SORT = sortWilayah(coreKota);
const KECAMATAN_SORT = sortWilayah(coreKecamatan);
const KELURAHAN_SORT = sortWilayah(coreKelurahan);

/**
 * Parse filter induk berjenjang — WAJIB terisi (400 VAL-400 bila kosong,
 * jangan biarkan listing tanpa konteks) dan harus bilangan bulat >= 1.
 */
function parseFilterId(raw: string | undefined, field: string): number {
  if (raw === undefined || raw === "") {
    throw DomainError.validation([
      {
        field: `filter[${field}]`,
        message: `Wajib diisi — lookup berjenjang tanpa konteks induk ditolak (mis. ?filter[${field}]=1).`,
      },
    ]);
  }
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) {
    throw DomainError.validation([
      {
        field: `filter[${field}]`,
        message: `Harus bilangan bulat >= 1 (diterima: ${raw}).`,
      },
    ]);
  }
  return id;
}

/** Filter jenis kota opsional — nilai dibatasi enum kontrak (KOTA/KABUPATEN). */
function parseJenisKota(raw: string | undefined): JenisKota | undefined {
  if (raw === undefined || raw === "") return undefined;
  if (!(JENIS_KOTA as readonly string[]).includes(raw)) {
    throw DomainError.validation([
      {
        field: "filter[jenis]",
        message: `Harus KOTA / KABUPATEN (diterima: ${raw}).`,
      },
    ]);
  }
  return raw as JenisKota;
}

/** Kriteria list standar: soft-delete + search ILIKE nama. */
function whereNama(
  namaCol: typeof coreProvinsi.nama,
  deletedAtCol: typeof coreProvinsi.deletedAt,
  search: string | undefined,
) {
  return and(
    isNull(deletedAtCol),
    search ? ilike(namaCol, `%${search}%`) : undefined,
  );
}

@Injectable()
export class WilayahRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* -------------------------------------------------------------- */
  /* Provinsi                                                        */
  /* -------------------------------------------------------------- */

  /** List provinsi paged — filter ?search= nama; sort whitelist nama/kode/waktu. */
  async listProvinsi(exec: Db | Tx, query: unknown): Promise<Page<WilayahProvinsiView>> {
    const req = PageRequest.fromQuery(query);
    const search = req.filters["search"] || undefined;
    const where = whereNama(coreProvinsi.nama, coreProvinsi.deletedAt, search);
    const bounds = drizzlePageBounds(req, PROVINSI_SORT);
    const rows = await exec
      .select({
        id: coreProvinsi.id,
        kode: coreProvinsi.kode,
        nama: coreProvinsi.nama,
        version: coreProvinsi.version,
      })
      .from(coreProvinsi)
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(coreProvinsi.nama)]))
      .limit(bounds.limit)
      .offset(bounds.offset);
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(coreProvinsi)
      .where(where);
    return buildPage<WilayahProvinsiView>(rows, totals?.total ?? 0, req);
  }

  /** Satu provinsi hidup — 404 NOTF-404 bila absen/ter-soft-delete. */
  async getProvinsi(exec: Db | Tx, id: number): Promise<WilayahProvinsiView> {
    const [row] = await exec
      .select({
        id: coreProvinsi.id,
        kode: coreProvinsi.kode,
        nama: coreProvinsi.nama,
        version: coreProvinsi.version,
      })
      .from(coreProvinsi)
      .where(and(isNull(coreProvinsi.deletedAt), eq(coreProvinsi.id, id)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(`Provinsi id ${id} tidak ditemukan.`);
    }
    return row;
  }

  /* -------------------------------------------------------------- */
  /* Kota (kabupaten/kota) — wajib konteks provinsi                  */
  /* -------------------------------------------------------------- */

  /**
   * List kota paged — WAJIB ?filter[idProvinsi]= (400 bila kosong);
   * filter[jenis] opsional (KOTA/KABUPATEN); ?search= nama.
   */
  async listKota(exec: Db | Tx, query: unknown): Promise<Page<WilayahKotaView>> {
    const req = PageRequest.fromQuery(query);
    const idProvinsi = parseFilterId(req.filters["idProvinsi"], "idProvinsi");
    const jenis = parseJenisKota(req.filters["jenis"]);
    const search = req.filters["search"] || undefined;
    const where = and(
      isNull(coreKota.deletedAt),
      eq(coreKota.idCoreProvinsi, idProvinsi),
      jenis ? eq(coreKota.jenis, jenis) : undefined,
      search ? ilike(coreKota.nama, `%${search}%`) : undefined,
    );
    const bounds = drizzlePageBounds(req, KOTA_SORT);
    const rows = await exec
      .select({
        id: coreKota.id,
        kode: coreKota.kode,
        nama: coreKota.nama,
        // CHECK ck_core_kota_jenis menjamin 'KOTA' | 'KABUPATEN'.
        jenis: sql<JenisKota>`${coreKota.jenis}`,
        idCoreProvinsi: coreKota.idCoreProvinsi,
        provinsiNama: sql<string>`coalesce(${coreProvinsi.nama}, '')`,
        version: coreKota.version,
      })
      .from(coreKota)
      .leftJoin(coreProvinsi, eq(coreProvinsi.id, coreKota.idCoreProvinsi))
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(coreKota.nama)]))
      .limit(bounds.limit)
      .offset(bounds.offset);
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(coreKota)
      .leftJoin(coreProvinsi, eq(coreProvinsi.id, coreKota.idCoreProvinsi))
      .where(where);
    return buildPage<WilayahKotaView>(rows, totals?.total ?? 0, req);
  }

  /** Satu kota + nama provinsi — 404 NOTF-404 bila absen. */
  async getKota(exec: Db | Tx, id: number): Promise<WilayahKotaView> {
    const [row] = await exec
      .select({
        id: coreKota.id,
        kode: coreKota.kode,
        nama: coreKota.nama,
        // CHECK ck_core_kota_jenis menjamin 'KOTA' | 'KABUPATEN'.
        jenis: sql<JenisKota>`${coreKota.jenis}`,
        idCoreProvinsi: coreKota.idCoreProvinsi,
        provinsiNama: sql<string>`coalesce(${coreProvinsi.nama}, '')`,
        version: coreKota.version,
      })
      .from(coreKota)
      .leftJoin(coreProvinsi, eq(coreProvinsi.id, coreKota.idCoreProvinsi))
      .where(and(isNull(coreKota.deletedAt), eq(coreKota.id, id)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(`Kota id ${id} tidak ditemukan.`);
    }
    return row;
  }

  /* -------------------------------------------------------------- */
  /* Kecamatan — wajib konteks kota                                  */
  /* -------------------------------------------------------------- */

  /** List kecamatan paged — WAJIB ?filter[idKota]=; ?search= nama. */
  async listKecamatan(exec: Db | Tx, query: unknown): Promise<Page<WilayahKecamatanView>> {
    const req = PageRequest.fromQuery(query);
    const idKota = parseFilterId(req.filters["idKota"], "idKota");
    const search = req.filters["search"] || undefined;
    const where = and(
      isNull(coreKecamatan.deletedAt),
      eq(coreKecamatan.idCoreKota, idKota),
      search ? ilike(coreKecamatan.nama, `%${search}%`) : undefined,
    );
    const bounds = drizzlePageBounds(req, KECAMATAN_SORT);
    const rows = await exec
      .select({
        id: coreKecamatan.id,
        kode: coreKecamatan.kode,
        nama: coreKecamatan.nama,
        idCoreKota: coreKecamatan.idCoreKota,
        kotaNama: sql<string>`coalesce(${coreKota.nama}, '')`,
        version: coreKecamatan.version,
      })
      .from(coreKecamatan)
      .leftJoin(coreKota, eq(coreKota.id, coreKecamatan.idCoreKota))
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(coreKecamatan.nama)]))
      .limit(bounds.limit)
      .offset(bounds.offset);
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(coreKecamatan)
      .leftJoin(coreKota, eq(coreKota.id, coreKecamatan.idCoreKota))
      .where(where);
    return buildPage<WilayahKecamatanView>(rows, totals?.total ?? 0, req);
  }

  /** Satu kecamatan + nama kota — 404 NOTF-404 bila absen. */
  async getKecamatan(exec: Db | Tx, id: number): Promise<WilayahKecamatanView> {
    const [row] = await exec
      .select({
        id: coreKecamatan.id,
        kode: coreKecamatan.kode,
        nama: coreKecamatan.nama,
        idCoreKota: coreKecamatan.idCoreKota,
        kotaNama: sql<string>`coalesce(${coreKota.nama}, '')`,
        version: coreKecamatan.version,
      })
      .from(coreKecamatan)
      .leftJoin(coreKota, eq(coreKota.id, coreKecamatan.idCoreKota))
      .where(and(isNull(coreKecamatan.deletedAt), eq(coreKecamatan.id, id)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(`Kecamatan id ${id} tidak ditemukan.`);
    }
    return row;
  }

  /* -------------------------------------------------------------- */
  /* Kelurahan — wajib konteks kecamatan; kode pos opsional persis    */
  /* -------------------------------------------------------------- */

  /**
   * List kelurahan paged — WAJIB ?filter[idKecamatan]=; filter[kodePos]
   * opsional (persis, mis. 40115); ?search= nama.
   */
  async listKelurahan(exec: Db | Tx, query: unknown): Promise<Page<WilayahKelurahanView>> {
    const req = PageRequest.fromQuery(query);
    const idKecamatan = parseFilterId(req.filters["idKecamatan"], "idKecamatan");
    const kodePos = req.filters["kodePos"] || undefined;
    const search = req.filters["search"] || undefined;
    const where = and(
      isNull(coreKelurahan.deletedAt),
      eq(coreKelurahan.idCoreKecamatan, idKecamatan),
      kodePos ? eq(coreKelurahan.kodePos, kodePos) : undefined,
      search ? ilike(coreKelurahan.nama, `%${search}%`) : undefined,
    );
    const bounds = drizzlePageBounds(req, KELURAHAN_SORT);
    const rows = await exec
      .select({
        id: coreKelurahan.id,
        kode: coreKelurahan.kode,
        nama: coreKelurahan.nama,
        kodePos: coreKelurahan.kodePos,
        idCoreKecamatan: coreKelurahan.idCoreKecamatan,
        kecamatanNama: sql<string>`coalesce(${coreKecamatan.nama}, '')`,
        version: coreKelurahan.version,
      })
      .from(coreKelurahan)
      .leftJoin(coreKecamatan, eq(coreKecamatan.id, coreKelurahan.idCoreKecamatan))
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(coreKelurahan.nama)]))
      .limit(bounds.limit)
      .offset(bounds.offset);
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(coreKelurahan)
      .leftJoin(coreKecamatan, eq(coreKecamatan.id, coreKelurahan.idCoreKecamatan))
      .where(where);
    return buildPage<WilayahKelurahanView>(rows, totals?.total ?? 0, req);
  }

  /**
   * Satu kelurahan + RANTAI LENGKAP (kecamatan/kota/provinsi — nama & kode)
   * — bahan alamat member & payload ongkir SHP (M55). 404 bila absen.
   */
  async getKelurahan(exec: Db | Tx, id: number): Promise<WilayahKelurahanLengkapView> {
    const [row] = await exec
      .select({
        id: coreKelurahan.id,
        kode: coreKelurahan.kode,
        nama: coreKelurahan.nama,
        kodePos: coreKelurahan.kodePos,
        idCoreKecamatan: coreKelurahan.idCoreKecamatan,
        kecamatanNama: sql<string>`coalesce(${coreKecamatan.nama}, '')`,
        version: coreKelurahan.version,
        kodeKecamatan: sql<string>`coalesce(${coreKecamatan.kode}, '')`,
        kotaNama: sql<string>`coalesce(${coreKota.nama}, '')`,
        kodeKota: sql<string>`coalesce(${coreKota.kode}, '')`,
        provinsiNama: sql<string>`coalesce(${coreProvinsi.nama}, '')`,
        kodeProvinsi: sql<string>`coalesce(${coreProvinsi.kode}, '')`,
      })
      .from(coreKelurahan)
      .leftJoin(coreKecamatan, eq(coreKecamatan.id, coreKelurahan.idCoreKecamatan))
      .leftJoin(coreKota, eq(coreKota.id, coreKecamatan.idCoreKota))
      .leftJoin(coreProvinsi, eq(coreProvinsi.id, coreKota.idCoreProvinsi))
      .where(and(isNull(coreKelurahan.deletedAt), eq(coreKelurahan.id, id)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(`Kelurahan id ${id} tidak ditemukan.`);
    }
    return row;
  }

  /* -------------------------------------------------------------- */
  /* Kode pos — daftar kelurahan dengan kode_pos persis               */
  /* -------------------------------------------------------------- */

  /**
   * List kelurahan ber-kode pos persis (paged ringkas) — konsumen FE cek
   * otomatis kode pos & SHP (M55). Param `kodePos` sudah tervalidasi 5 digit
   * di controller (VAL-400).
   */
  async listKodePos(
    exec: Db | Tx,
    kodePos: string,
    query: unknown,
  ): Promise<Page<WilayahKelurahanView>> {
    const req = PageRequest.fromQuery(query);
    const search = req.filters["search"] || undefined;
    const where = and(
      isNull(coreKelurahan.deletedAt),
      eq(coreKelurahan.kodePos, kodePos),
      search ? ilike(coreKelurahan.nama, `%${search}%`) : undefined,
    );
    const bounds = drizzlePageBounds(req, KELURAHAN_SORT);
    const rows = await exec
      .select({
        id: coreKelurahan.id,
        kode: coreKelurahan.kode,
        nama: coreKelurahan.nama,
        kodePos: coreKelurahan.kodePos,
        idCoreKecamatan: coreKelurahan.idCoreKecamatan,
        kecamatanNama: sql<string>`coalesce(${coreKecamatan.nama}, '')`,
        version: coreKelurahan.version,
      })
      .from(coreKelurahan)
      .leftJoin(coreKecamatan, eq(coreKecamatan.id, coreKelurahan.idCoreKecamatan))
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(coreKelurahan.nama)]))
      .limit(bounds.limit)
      .offset(bounds.offset);
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(coreKelurahan)
      .leftJoin(coreKecamatan, eq(coreKecamatan.id, coreKelurahan.idCoreKecamatan))
      .where(where);
    return buildPage<WilayahKelurahanView>(rows, totals?.total ?? 0, req);
  }
}
