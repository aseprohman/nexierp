/**
 * WilayahAdminRepository — SATU-SATUNYA pengguna schema Drizzle fitur
 * WILAYAH ADMIN (CRUD/tulis referensi wilayah Indonesia, 4 level MASTER:
 * core_provinsi → core_kota → core_kecamatan → core_kelurahan, ddl/42).
 *
 * Query dipindah VERBATIM dari `wilayah_admin/wilayah-admin.service.ts`
 * (gelombang 2 refactor modul core):
 *  - assert baris hidup (404 WLY-005) & muat view level itu (join nama
 *    induk) melempar DomainError di repo — pola `assertOrder` shipment;
 *  - pre-check kode hidup duplikat HANYA query (`{id} | null`) — 409 WLY-004
 *    diputuskan service (teks error + tangkap race 23505 tetap di sana);
 *  - hitung child hidup (guard ubah kode WLY-001 & hapus WLY-003);
 *  - INSERT/UPDATE/soft-delete per tabel — nilai kolom bisnis (entityId
 *    randomUUID, kode, nama, jenis, parent, kodePos, version bump) dibangun
 *    service; WHERE optimistic-lock `version` bagian query. Race uq_*_kode_
 *    hidup (23505) DILEMPAR MENTAH — service memetakan via kodePgWly.
 *
 * Aturan bisnis murni (prefix anak = kode induk WLY-001, versi bentrok
 * WLY-002, pesan error) tetap di service/domain — di sini hanya I/O.
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (tulis + audit dalam SATU tx).
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, eq, isNull, sql } from "drizzle-orm";

import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import {
  coreKecamatan,
  coreKelurahan,
  coreKota,
  coreProvinsi,
} from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";
import {
  KODE_ERROR_WLY,
  type JenisKota,
  type WilayahKecamatanView,
  type WilayahKelurahanView,
  type WilayahKotaView,
} from "@nexierp/schemas";

/** Alias baris drizzle ($inferSelect) — tabel MASTER wilayah. */
export type ProvinsiRow = typeof coreProvinsi.$inferSelect;
export type KotaRow = typeof coreKota.$inferSelect;
export type KecamatanRow = typeof coreKecamatan.$inferSelect;
export type KelurahanRow = typeof coreKelurahan.$inferSelect;
/** Nilai insert (entityId randomUUID + kolom bisnis dibangun service). */
export type ProvinsiBaru = typeof coreProvinsi.$inferInsert;
export type KotaBaru = typeof coreKota.$inferInsert;
export type KecamatanBaru = typeof coreKecamatan.$inferInsert;
export type KelurahanBaru = typeof coreKelurahan.$inferInsert;
/** Nilai update (set parsial + version bump dibangun service). */
export type ProvinsiUbahSet = Partial<typeof coreProvinsi.$inferInsert>;
export type KotaUbahSet = Partial<typeof coreKota.$inferInsert>;
export type KecamatanUbahSet = Partial<typeof coreKecamatan.$inferInsert>;
export type KelurahanUbahSet = Partial<typeof coreKelurahan.$inferInsert>;

@Injectable()
export class WilayahAdminRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* -------------------------------------------------------------- */
  /* Assert baris hidup (404 WLY-005)                                */
  /* -------------------------------------------------------------- */

  /** Baris provinsi hidup — 404 WLY-005 bila absen/ter-soft-delete. */
  async assertProvinsiAda(exec: Db | Tx, id: number): Promise<ProvinsiRow> {
    const [row] = await exec
      .select()
      .from(coreProvinsi)
      .where(and(isNull(coreProvinsi.deletedAt), eq(coreProvinsi.id, id)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Provinsi id ${id} tidak ditemukan (WLY-005).`,
        KODE_ERROR_WLY.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  async assertKotaAda(exec: Db | Tx, id: number): Promise<KotaRow> {
    const [row] = await exec
      .select()
      .from(coreKota)
      .where(and(isNull(coreKota.deletedAt), eq(coreKota.id, id)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Kota id ${id} tidak ditemukan (WLY-005).`,
        KODE_ERROR_WLY.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  async assertKecamatanAda(exec: Db | Tx, id: number): Promise<KecamatanRow> {
    const [row] = await exec
      .select()
      .from(coreKecamatan)
      .where(and(isNull(coreKecamatan.deletedAt), eq(coreKecamatan.id, id)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Kecamatan id ${id} tidak ditemukan (WLY-005).`,
        KODE_ERROR_WLY.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  async assertKelurahanAda(exec: Db | Tx, id: number): Promise<KelurahanRow> {
    const [row] = await exec
      .select()
      .from(coreKelurahan)
      .where(and(isNull(coreKelurahan.deletedAt), eq(coreKelurahan.id, id)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Kelurahan id ${id} tidak ditemukan (WLY-005).`,
        KODE_ERROR_WLY.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /* -------------------------------------------------------------- */
  /* Pre-check kode hidup duplikat (409 WLY-004 diputuskan service)  */
  /* -------------------------------------------------------------- */

  /** Provinsi hidup ber-kode sama — null bila kode bebas (race → 23505). */
  async cariKodeHidupProvinsi(
    exec: Db | Tx,
    kode: string,
  ): Promise<{ id: number } | null> {
    const [dupe] = await exec
      .select({ id: coreProvinsi.id })
      .from(coreProvinsi)
      .where(and(eq(coreProvinsi.kode, kode), isNull(coreProvinsi.deletedAt)))
      .limit(1);
    return dupe ?? null;
  }

  /** Kota hidup ber-kode sama — null bila kode bebas. */
  async cariKodeHidupKota(
    exec: Db | Tx,
    kode: string,
  ): Promise<{ id: number } | null> {
    const [dupe] = await exec
      .select({ id: coreKota.id })
      .from(coreKota)
      .where(and(eq(coreKota.kode, kode), isNull(coreKota.deletedAt)))
      .limit(1);
    return dupe ?? null;
  }

  /** Kecamatan hidup ber-kode sama — null bila kode bebas. */
  async cariKodeHidupKecamatan(
    exec: Db | Tx,
    kode: string,
  ): Promise<{ id: number } | null> {
    const [dupe] = await exec
      .select({ id: coreKecamatan.id })
      .from(coreKecamatan)
      .where(and(eq(coreKecamatan.kode, kode), isNull(coreKecamatan.deletedAt)))
      .limit(1);
    return dupe ?? null;
  }

  /** Kelurahan hidup ber-kode sama — null bila kode bebas. */
  async cariKodeHidupKelurahan(
    exec: Db | Tx,
    kode: string,
  ): Promise<{ id: number } | null> {
    const [dupe] = await exec
      .select({ id: coreKelurahan.id })
      .from(coreKelurahan)
      .where(and(eq(coreKelurahan.kode, kode), isNull(coreKelurahan.deletedAt)))
      .limit(1);
    return dupe ?? null;
  }

  /* -------------------------------------------------------------- */
  /* Hitung child hidup (guard ubah kode WLY-001 & hapus WLY-003)    */
  /* -------------------------------------------------------------- */

  /** Jumlah kota hidup satu provinsi. */
  async hitungKotaHidup(exec: Db | Tx, idProvinsi: number): Promise<number> {
    const [row] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(coreKota)
      .where(and(eq(coreKota.idCoreProvinsi, idProvinsi), isNull(coreKota.deletedAt)));
    return row?.total ?? 0;
  }

  /** Jumlah kecamatan hidup satu kota. */
  async hitungKecamatanHidup(exec: Db | Tx, idKota: number): Promise<number> {
    const [row] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(coreKecamatan)
      .where(and(eq(coreKecamatan.idCoreKota, idKota), isNull(coreKecamatan.deletedAt)));
    return row?.total ?? 0;
  }

  /** Jumlah kelurahan hidup satu kecamatan. */
  async hitungKelurahanHidup(exec: Db | Tx, idKecamatan: number): Promise<number> {
    const [row] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(coreKelurahan)
      .where(
        and(
          eq(coreKelurahan.idCoreKecamatan, idKecamatan),
          isNull(coreKelurahan.deletedAt),
        ),
      );
    return row?.total ?? 0;
  }

  /* -------------------------------------------------------------- */
  /* Muat view level itu (join nama induk) — respons create/update   */
  /* -------------------------------------------------------------- */

  /** Satu kota + nama provinsi — 404 WLY-005 bila absen. */
  async muatKotaView(exec: Db | Tx, id: number): Promise<WilayahKotaView> {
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
      throw DomainError.notFound(
        `Kota id ${id} tidak ditemukan (WLY-005).`,
        KODE_ERROR_WLY.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /** Satu kecamatan + nama kota — 404 WLY-005 bila absen. */
  async muatKecamatanView(
    exec: Db | Tx,
    id: number,
  ): Promise<WilayahKecamatanView> {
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
      throw DomainError.notFound(
        `Kecamatan id ${id} tidak ditemukan (WLY-005).`,
        KODE_ERROR_WLY.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /** Satu kelurahan + nama kecamatan — 404 WLY-005 bila absen. */
  async muatKelurahanView(
    exec: Db | Tx,
    id: number,
  ): Promise<WilayahKelurahanView> {
    const [row] = await exec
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
      .where(and(isNull(coreKelurahan.deletedAt), eq(coreKelurahan.id, id)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Kelurahan id ${id} tidak ditemukan (WLY-005).`,
        KODE_ERROR_WLY.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /* -------------------------------------------------------------- */
  /* CRUD — provinsi                                                 */
  /* -------------------------------------------------------------- */

  /** Insert provinsi → baris lengkap; race uq kode hidup (23505) mentah. */
  async insertProvinsi(exec: Db | Tx, nilai: ProvinsiBaru): Promise<ProvinsiRow> {
    const [row] = await exec.insert(coreProvinsi).values(nilai).returning();
    return row;
  }

  /**
   * Update provinsi hidup + optimistic lock (`version` = versiServer di
   * WHERE) → baris ter-update; `undefined` = versi bentrok (409 WLY-004
   * versi diputuskan service).
   */
  async updateProvinsi(
    exec: Db | Tx,
    id: number,
    versiServer: number,
    set: ProvinsiUbahSet,
  ): Promise<ProvinsiRow | undefined> {
    const [updated] = await exec
      .update(coreProvinsi)
      .set(set)
      .where(
        and(
          eq(coreProvinsi.id, id),
          eq(coreProvinsi.version, versiServer),
          isNull(coreProvinsi.deletedAt),
        ),
      )
      .returning();
    return updated;
  }

  /**
   * Soft delete provinsi (deleted_at + version bump + updatedAt) dengan
   * optimistic lock → `{id}`; `undefined` = versi bentrok.
   */
  async softDeleteProvinsi(
    exec: Db | Tx,
    id: number,
    versiServer: number,
  ): Promise<{ id: number } | undefined> {
    const [updated] = await exec
      .update(coreProvinsi)
      .set({ deletedAt: new Date(), version: versiServer + 1, updatedAt: new Date() })
      .where(
        and(
          eq(coreProvinsi.id, id),
          eq(coreProvinsi.version, versiServer),
          isNull(coreProvinsi.deletedAt),
        ),
      )
      .returning({ id: coreProvinsi.id });
    return updated;
  }

  /* -------------------------------------------------------------- */
  /* CRUD — kota                                                     */
  /* -------------------------------------------------------------- */

  /** Insert kota → baris lengkap; race uq kode hidup (23505) mentah. */
  async insertKota(exec: Db | Tx, nilai: KotaBaru): Promise<KotaRow> {
    const [row] = await exec.insert(coreKota).values(nilai).returning();
    return row;
  }

  /** Update kota hidup + optimistic lock → baris ter-update / undefined. */
  async updateKota(
    exec: Db | Tx,
    id: number,
    versiServer: number,
    set: KotaUbahSet,
  ): Promise<KotaRow | undefined> {
    const [updated] = await exec
      .update(coreKota)
      .set(set)
      .where(
        and(
          eq(coreKota.id, id),
          eq(coreKota.version, versiServer),
          isNull(coreKota.deletedAt),
        ),
      )
      .returning();
    return updated;
  }

  /** Soft delete kota dengan optimistic lock → `{id}` / undefined. */
  async softDeleteKota(
    exec: Db | Tx,
    id: number,
    versiServer: number,
  ): Promise<{ id: number } | undefined> {
    const [updated] = await exec
      .update(coreKota)
      .set({ deletedAt: new Date(), version: versiServer + 1, updatedAt: new Date() })
      .where(
        and(
          eq(coreKota.id, id),
          eq(coreKota.version, versiServer),
          isNull(coreKota.deletedAt),
        ),
      )
      .returning({ id: coreKota.id });
    return updated;
  }

  /* -------------------------------------------------------------- */
  /* CRUD — kecamatan                                                */
  /* -------------------------------------------------------------- */

  /** Insert kecamatan → baris lengkap; race uq kode hidup (23505) mentah. */
  async insertKecamatan(exec: Db | Tx, nilai: KecamatanBaru): Promise<KecamatanRow> {
    const [row] = await exec.insert(coreKecamatan).values(nilai).returning();
    return row;
  }

  /** Update kecamatan hidup + optimistic lock → baris ter-update / undefined. */
  async updateKecamatan(
    exec: Db | Tx,
    id: number,
    versiServer: number,
    set: KecamatanUbahSet,
  ): Promise<KecamatanRow | undefined> {
    const [updated] = await exec
      .update(coreKecamatan)
      .set(set)
      .where(
        and(
          eq(coreKecamatan.id, id),
          eq(coreKecamatan.version, versiServer),
          isNull(coreKecamatan.deletedAt),
        ),
      )
      .returning();
    return updated;
  }

  /** Soft delete kecamatan dengan optimistic lock → `{id}` / undefined. */
  async softDeleteKecamatan(
    exec: Db | Tx,
    id: number,
    versiServer: number,
  ): Promise<{ id: number } | undefined> {
    const [updated] = await exec
      .update(coreKecamatan)
      .set({ deletedAt: new Date(), version: versiServer + 1, updatedAt: new Date() })
      .where(
        and(
          eq(coreKecamatan.id, id),
          eq(coreKecamatan.version, versiServer),
          isNull(coreKecamatan.deletedAt),
        ),
      )
      .returning({ id: coreKecamatan.id });
    return updated;
  }

  /* -------------------------------------------------------------- */
  /* CRUD — kelurahan/desa                                           */
  /* -------------------------------------------------------------- */

  /** Insert kelurahan → baris lengkap; race uq kode hidup (23505) mentah. */
  async insertKelurahan(exec: Db | Tx, nilai: KelurahanBaru): Promise<KelurahanRow> {
    const [row] = await exec.insert(coreKelurahan).values(nilai).returning();
    return row;
  }

  /** Update kelurahan hidup + optimistic lock → baris ter-update / undefined. */
  async updateKelurahan(
    exec: Db | Tx,
    id: number,
    versiServer: number,
    set: KelurahanUbahSet,
  ): Promise<KelurahanRow | undefined> {
    const [updated] = await exec
      .update(coreKelurahan)
      .set(set)
      .where(
        and(
          eq(coreKelurahan.id, id),
          eq(coreKelurahan.version, versiServer),
          isNull(coreKelurahan.deletedAt),
        ),
      )
      .returning();
    return updated;
  }

  /** Soft delete kelurahan (level daun — tanpa child-check) → `{id}` / undefined. */
  async softDeleteKelurahan(
    exec: Db | Tx,
    id: number,
    versiServer: number,
  ): Promise<{ id: number } | undefined> {
    const [updated] = await exec
      .update(coreKelurahan)
      .set({ deletedAt: new Date(), version: versiServer + 1, updatedAt: new Date() })
      .where(
        and(
          eq(coreKelurahan.id, id),
          eq(coreKelurahan.version, versiServer),
          isNull(coreKelurahan.deletedAt),
        ),
      )
      .returning({ id: coreKelurahan.id });
    return updated;
  }
}
