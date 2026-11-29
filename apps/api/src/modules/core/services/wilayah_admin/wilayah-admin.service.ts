/**
 * Service WILAYAH ADMIN — CRUD (tulis) referensi wilayah Indonesia (4 level
 * MASTER: core_provinsi → core_kota → core_kecamatan → core_kelurahan,
 * ddl/42-core-wilayah.sql).
 *
 * TERPISAH dari WilayahService (lookup baca-saja) — mutasi di folder fitur
 * sendiri agar SET RBAC `system.wilayah_admin` terpisah dari SET baca
 * `system.wilayah` (shipment_staf yang hanya lookup TIDAK otomatis dapat
 * tulis; admin global dapat semua SET via bootstrap scanroutes).
 *
 * Query Drizzle (assert baris hidup, pre-check kode duplikat, hitung child,
 * insert/update/soft-delete + optimistic lock `version`, muat view level
 * itu) kini di `WilayahAdminRepository` (executor `Db | Tx` diteruskan
 * service); service = orkestrasi dalam `uow.withTransaction` — nilai
 * INSERT/UPDATE (entityId randomUUID, kode, nama, jenis, parent, kodePos,
 * version bump) dibangun di sini, dan RACE uq_*_kode_hidup (23505) tetap
 * DITANGKAP DI SINI via `kodePgWly` → 409 WLY-004.
 *
 * Aturan bisnis (kode error `KODE_ERROR_WLY` dari @nexierp/schemas):
 *  - WLY-001 (422): prefix kode anak WAJIB = kode induk (kota startsWith
 *    provinsi; kecamatan startsWith kota; kelurahan startsWith kecamatan —
 *    struktur Kepmendagri berjenjang); kode induk yang masih punya child
 *    TIDAK boleh diubah (ubah child lebih dulu — jaga konsistensi prefix);
 *  - WLY-002 (409): optimistic locking `version` (kirim ≠ server);
 *  - WLY-003 (409): soft delete ditolak bila masih punya child hidup
 *    (kelurahan bebas child — langsung boleh);
 *  - WLY-004 (409): kode hidup duplikat (pre-check + race 23505 uq_*_kode_hidup);
 *  - WLY-005 (404): baris/induk tidak ditemukan atau ter-soft-delete.
 *
 * Konvensi mutasi (pola users.service rbac — temuan P1 audit-backend-core §C):
 *  - SEMUA tulis dalam `UnitOfWork.withTransaction` + `AuditService.append`
 *    transaksi yang sama; aktor dari JWT (MutationContext), BUKAN payload;
 *  - audit `moduleKey: "system"` (konvensi core service lain di modul ini),
 *    entityType "core_provinsi"/"core_kota"/"core_kecamatan"/"core_kelurahan";
 *  - entityId baris baru = randomUUID (entity_id kolom DDL, uq entity_id).
 *
 * Kontrak DTO/VIEW hanya dari `@nexierp/schemas` (core/wilayah.ts) — respons
 * create/update = view level itu (join nama induk), delete = `{ ok: true }`.
 */
import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";

import { AuditService } from "@/core/audit";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import {
  KODE_ERROR_WLY,
  type JenisKota,
  type WilayahKecamatanBuat,
  type WilayahKecamatanHapus,
  type WilayahKecamatanUbah,
  type WilayahKecamatanView,
  type WilayahKelurahanBuat,
  type WilayahKelurahanHapus,
  type WilayahKelurahanUbah,
  type WilayahKelurahanView,
  type WilayahKotaBuat,
  type WilayahKotaHapus,
  type WilayahKotaUbah,
  type WilayahKotaView,
  type WilayahProvinsiBuat,
  type WilayahProvinsiHapus,
  type WilayahProvinsiUbah,
  type WilayahProvinsiView,
} from "@nexierp/schemas";

import { mutationActor, type MutationContext } from "@/modules/core/shared/views";
import {
  WilayahAdminRepository,
  type KelurahanRow,
  type KecamatanRow,
  type KotaRow,
  type ProvinsiRow,
} from "@/modules/core/repositories/wilayah_admin/wilayah-admin.repository";

/** Kode error PG (23505/…) dari error drizzle — pola `kodePg` shp/pgw (race). */
function kodePgWly(err: unknown): string {
  return (
    (err as { code?: string; cause?: { code?: string } })?.code ??
    (err as { cause?: { code?: string } })?.cause?.code ??
    ""
  );
}

@Injectable()
export class WilayahAdminService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: WilayahAdminRepository,
  ) {}

  /* -------------------------------------------------------------- */
  /* Provinsi                                                        */
  /* -------------------------------------------------------------- */

  /** Buat provinsi — kode 2 digit unik hidup (409 WLY-004 bila duplikat). */
  async createProvinsi(
    input: WilayahProvinsiBuat,
    ctx: MutationContext,
  ): Promise<WilayahProvinsiView> {
    return this.uow.withTransaction(async (tx) => {
      const dupe = await this.repo.cariKodeHidupProvinsi(tx, input.kode);
      if (dupe) throw this.errDuplikat("Provinsi", input.kode);
      let row: ProvinsiRow;
      try {
        row = await this.repo.insertProvinsi(tx, {
          entityId: randomUUID(),
          kode: input.kode,
          nama: input.nama,
          version: 1,
        });
      } catch (err) {
        // Race uq_core_provinsi_kode_hidup (baris hidup lain menyambar kode).
        if (kodePgWly(err) === "23505") {
          throw this.errDuplikat("Provinsi", input.kode);
        }
        throw err;
      }
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_provinsi",
          entityId: String(row.id),
          action: "create",
          afterValue: { kode: row.kode, nama: row.nama },
          actor: mutationActor(ctx),
        },
      ]);
      return { id: row.id, kode: row.kode, nama: row.nama, version: row.version };
    });
  }

  /**
   * Ubah provinsi — nama bebas; kode hanya bila TANPA child kota hidup
   * (prefix child jadi inkonsisten — 422 WLY-001 "ubah child lebih dulu").
   */
  async updateProvinsi(
    id: number,
    input: WilayahProvinsiUbah,
    ctx: MutationContext,
  ): Promise<WilayahProvinsiView> {
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertProvinsiAda(tx, id);
      this.tolakVersiBentrok("Provinsi", row.kode, row.version, input.version);
      const kodeBaru = input.kode ?? row.kode;
      if (kodeBaru !== row.kode) {
        const n = await this.repo.hitungKotaHidup(tx, id);
        if (n > 0) this.tolakKodeDipakaiChild("Provinsi", row.kode, n, "kota");
      }
      let updated: ProvinsiRow | undefined;
      try {
        updated = await this.repo.updateProvinsi(tx, id, row.version, {
          kode: kodeBaru,
          nama: input.nama ?? row.nama,
          version: row.version + 1,
          updatedAt: new Date(),
        });
      } catch (err) {
        if (kodePgWly(err) === "23505") {
          throw this.errDuplikat("Provinsi", kodeBaru);
        }
        throw err;
      }
      if (!updated) {
        throw this.errVersi("Provinsi", row.kode, row.version);
      }
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_provinsi",
          entityId: String(id),
          action: "update",
          beforeValue: { kode: row.kode, nama: row.nama },
          afterValue: {
            kode: updated.kode,
            nama: updated.nama,
            version: updated.version,
          },
          actor: mutationActor(ctx),
        },
      ]);
      return { id: updated.id, kode: updated.kode, nama: updated.nama, version: updated.version };
    });
  }

  /**
   * Hapus lunak provinsi — ditolak 409 WLY-003 bila masih punya kota hidup
   * (FK RESTRICT juga menahan hard-delete; referensi daerah nonaktif =
   * deleted_at, bukan hapus — K-10).
   */
  async deleteProvinsi(
    id: number,
    input: WilayahProvinsiHapus,
    ctx: MutationContext,
  ): Promise<{ ok: true }> {
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertProvinsiAda(tx, id);
      this.tolakVersiBentrok("Provinsi", row.kode, row.version, input.version);
      const n = await this.repo.hitungKotaHidup(tx, id);
      if (n > 0) {
        throw DomainError.conflict(
          `Provinsi '${row.nama}' masih punya ${n} kota — hapus child lebih dulu (WLY-003).`,
          KODE_ERROR_WLY.TERPAKAI,
        );
      }
      const updated = await this.repo.softDeleteProvinsi(tx, id, row.version);
      if (!updated) {
        throw this.errVersi("Provinsi", row.kode, row.version);
      }
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_provinsi",
          entityId: String(id),
          action: "delete",
          beforeValue: { kode: row.kode, nama: row.nama },
          afterValue: { deleted: true, version: row.version + 1 },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      return { ok: true };
    });
  }

  /* -------------------------------------------------------------- */
  /* Kota (kabupaten/kota) — parent provinsi                         */
  /* -------------------------------------------------------------- */

  /** Buat kota — parent wajib ada (404 WLY-005); kode = prefix provinsi (422). */
  async createKota(
    input: WilayahKotaBuat,
    ctx: MutationContext,
  ): Promise<WilayahKotaView> {
    return this.uow.withTransaction(async (tx) => {
      const provinsi = await this.repo.assertProvinsiAda(tx, input.idCoreProvinsi);
      this.tolakPrefixAnak("Kota", input.kode, "provinsi", provinsi.kode);
      const dupe = await this.repo.cariKodeHidupKota(tx, input.kode);
      if (dupe) throw this.errDuplikat("Kota", input.kode);
      let row: KotaRow;
      try {
        row = await this.repo.insertKota(tx, {
          entityId: randomUUID(),
          kode: input.kode,
          nama: input.nama,
          jenis: input.jenis,
          idCoreProvinsi: input.idCoreProvinsi,
          version: 1,
        });
      } catch (err) {
        if (kodePgWly(err) === "23505") {
          throw this.errDuplikat("Kota", input.kode);
        }
        throw err;
      }
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_kota",
          entityId: String(row.id),
          action: "create",
          afterValue: {
            kode: row.kode,
            nama: row.nama,
            jenis: row.jenis,
            idCoreProvinsi: row.idCoreProvinsi,
          },
          actor: mutationActor(ctx),
        },
      ]);
      return {
        id: row.id,
        kode: row.kode,
        nama: row.nama,
        jenis: row.jenis as JenisKota, // CHECK ck_core_kota_jenis
        idCoreProvinsi: row.idCoreProvinsi,
        provinsiNama: provinsi.nama,
        version: row.version,
      };
    });
  }

  /**
   * Ubah kota — nama/jenis bebas; pindah parent atau ubah kode → parent baru
   * wajib ada + prefix tetap; kode hanya bila TANPA child kecamatan hidup.
   */
  async updateKota(
    id: number,
    input: WilayahKotaUbah,
    ctx: MutationContext,
  ): Promise<WilayahKotaView> {
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertKotaAda(tx, id);
      this.tolakVersiBentrok("Kota", row.kode, row.version, input.version);
      const idProvinsiTarget = input.idCoreProvinsi ?? row.idCoreProvinsi;
      const provinsi = await this.repo.assertProvinsiAda(tx, idProvinsiTarget);
      const kodeBaru = input.kode ?? row.kode;
      this.tolakPrefixAnak("Kota", kodeBaru, "provinsi", provinsi.kode);
      if (kodeBaru !== row.kode) {
        const n = await this.repo.hitungKecamatanHidup(tx, id);
        if (n > 0) {
          this.tolakKodeDipakaiChild("Kota", row.kode, n, "kecamatan");
        }
      }
      let updated: KotaRow | undefined;
      try {
        updated = await this.repo.updateKota(tx, id, row.version, {
          kode: kodeBaru,
          nama: input.nama ?? row.nama,
          jenis: input.jenis ?? row.jenis,
          idCoreProvinsi: idProvinsiTarget,
          version: row.version + 1,
          updatedAt: new Date(),
        });
      } catch (err) {
        if (kodePgWly(err) === "23505") {
          throw this.errDuplikat("Kota", kodeBaru);
        }
        throw err;
      }
      if (!updated) {
        throw this.errVersi("Kota", row.kode, row.version);
      }
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_kota",
          entityId: String(id),
          action: "update",
          beforeValue: {
            kode: row.kode,
            nama: row.nama,
            jenis: row.jenis,
            idCoreProvinsi: row.idCoreProvinsi,
          },
          afterValue: {
            kode: updated.kode,
            nama: updated.nama,
            jenis: updated.jenis,
            idCoreProvinsi: updated.idCoreProvinsi,
            version: updated.version,
          },
          actor: mutationActor(ctx),
        },
      ]);
      return this.repo.muatKotaView(tx, id);
    });
  }

  /** Hapus lunak kota — ditolak 409 WLY-003 bila masih punya kecamatan hidup. */
  async deleteKota(
    id: number,
    input: WilayahKotaHapus,
    ctx: MutationContext,
  ): Promise<{ ok: true }> {
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertKotaAda(tx, id);
      this.tolakVersiBentrok("Kota", row.kode, row.version, input.version);
      const n = await this.repo.hitungKecamatanHidup(tx, id);
      if (n > 0) {
        throw DomainError.conflict(
          `Kota '${row.nama}' masih punya ${n} kecamatan — hapus child lebih dulu (WLY-003).`,
          KODE_ERROR_WLY.TERPAKAI,
        );
      }
      const updated = await this.repo.softDeleteKota(tx, id, row.version);
      if (!updated) {
        throw this.errVersi("Kota", row.kode, row.version);
      }
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_kota",
          entityId: String(id),
          action: "delete",
          beforeValue: { kode: row.kode, nama: row.nama },
          afterValue: { deleted: true, version: row.version + 1 },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      return { ok: true };
    });
  }

  /* -------------------------------------------------------------- */
  /* Kecamatan — parent kota                                         */
  /* -------------------------------------------------------------- */

  /** Buat kecamatan — parent wajib ada (404 WLY-005); kode = prefix kota (422). */
  async createKecamatan(
    input: WilayahKecamatanBuat,
    ctx: MutationContext,
  ): Promise<WilayahKecamatanView> {
    return this.uow.withTransaction(async (tx) => {
      const kota = await this.repo.assertKotaAda(tx, input.idCoreKota);
      this.tolakPrefixAnak("Kecamatan", input.kode, "kota", kota.kode);
      const dupe = await this.repo.cariKodeHidupKecamatan(tx, input.kode);
      if (dupe) throw this.errDuplikat("Kecamatan", input.kode);
      let row: KecamatanRow;
      try {
        row = await this.repo.insertKecamatan(tx, {
          entityId: randomUUID(),
          kode: input.kode,
          nama: input.nama,
          idCoreKota: input.idCoreKota,
          version: 1,
        });
      } catch (err) {
        if (kodePgWly(err) === "23505") {
          throw this.errDuplikat("Kecamatan", input.kode);
        }
        throw err;
      }
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_kecamatan",
          entityId: String(row.id),
          action: "create",
          afterValue: {
            kode: row.kode,
            nama: row.nama,
            idCoreKota: row.idCoreKota,
          },
          actor: mutationActor(ctx),
        },
      ]);
      return {
        id: row.id,
        kode: row.kode,
        nama: row.nama,
        idCoreKota: row.idCoreKota,
        kotaNama: kota.nama,
        version: row.version,
      };
    });
  }

  /** Ubah kecamatan — pindah kota/ubah kode → prefix tetap; kode hanya bila
   * TANPA child kelurahan hidup. */
  async updateKecamatan(
    id: number,
    input: WilayahKecamatanUbah,
    ctx: MutationContext,
  ): Promise<WilayahKecamatanView> {
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertKecamatanAda(tx, id);
      this.tolakVersiBentrok("Kecamatan", row.kode, row.version, input.version);
      const idKotaTarget = input.idCoreKota ?? row.idCoreKota;
      const kota = await this.repo.assertKotaAda(tx, idKotaTarget);
      const kodeBaru = input.kode ?? row.kode;
      this.tolakPrefixAnak("Kecamatan", kodeBaru, "kota", kota.kode);
      if (kodeBaru !== row.kode) {
        const n = await this.repo.hitungKelurahanHidup(tx, id);
        if (n > 0) {
          this.tolakKodeDipakaiChild("Kecamatan", row.kode, n, "kelurahan");
        }
      }
      let updated: KecamatanRow | undefined;
      try {
        updated = await this.repo.updateKecamatan(tx, id, row.version, {
          kode: kodeBaru,
          nama: input.nama ?? row.nama,
          idCoreKota: idKotaTarget,
          version: row.version + 1,
          updatedAt: new Date(),
        });
      } catch (err) {
        if (kodePgWly(err) === "23505") {
          throw this.errDuplikat("Kecamatan", kodeBaru);
        }
        throw err;
      }
      if (!updated) {
        throw this.errVersi("Kecamatan", row.kode, row.version);
      }
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_kecamatan",
          entityId: String(id),
          action: "update",
          beforeValue: {
            kode: row.kode,
            nama: row.nama,
            idCoreKota: row.idCoreKota,
          },
          afterValue: {
            kode: updated.kode,
            nama: updated.nama,
            idCoreKota: updated.idCoreKota,
            version: updated.version,
          },
          actor: mutationActor(ctx),
        },
      ]);
      return this.repo.muatKecamatanView(tx, id);
    });
  }

  /** Hapus lunak kecamatan — ditolak 409 WLY-003 bila masih punya kelurahan hidup. */
  async deleteKecamatan(
    id: number,
    input: WilayahKecamatanHapus,
    ctx: MutationContext,
  ): Promise<{ ok: true }> {
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertKecamatanAda(tx, id);
      this.tolakVersiBentrok("Kecamatan", row.kode, row.version, input.version);
      const n = await this.repo.hitungKelurahanHidup(tx, id);
      if (n > 0) {
        throw DomainError.conflict(
          `Kecamatan '${row.nama}' masih punya ${n} kelurahan — hapus child lebih dulu (WLY-003).`,
          KODE_ERROR_WLY.TERPAKAI,
        );
      }
      const updated = await this.repo.softDeleteKecamatan(tx, id, row.version);
      if (!updated) {
        throw this.errVersi("Kecamatan", row.kode, row.version);
      }
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_kecamatan",
          entityId: String(id),
          action: "delete",
          beforeValue: { kode: row.kode, nama: row.nama },
          afterValue: { deleted: true, version: row.version + 1 },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      return { ok: true };
    });
  }

  /* -------------------------------------------------------------- */
  /* Kelurahan/Desa — parent kecamatan; kode pos opsional             */
  /* -------------------------------------------------------------- */

  /** Buat kelurahan — parent wajib ada (404 WLY-005); kode = prefix kecamatan. */
  async createKelurahan(
    input: WilayahKelurahanBuat,
    ctx: MutationContext,
  ): Promise<WilayahKelurahanView> {
    return this.uow.withTransaction(async (tx) => {
      const kecamatan = await this.repo.assertKecamatanAda(tx, input.idCoreKecamatan);
      this.tolakPrefixAnak("Kelurahan", input.kode, "kecamatan", kecamatan.kode);
      const dupe = await this.repo.cariKodeHidupKelurahan(tx, input.kode);
      if (dupe) throw this.errDuplikat("Kelurahan", input.kode);
      let row: KelurahanRow;
      try {
        row = await this.repo.insertKelurahan(tx, {
          entityId: randomUUID(),
          kode: input.kode,
          nama: input.nama,
          kodePos: input.kodePos ?? null, // nullish → kolom NULL bila absen
          idCoreKecamatan: input.idCoreKecamatan,
          version: 1,
        });
      } catch (err) {
        if (kodePgWly(err) === "23505") {
          throw this.errDuplikat("Kelurahan", input.kode);
        }
        throw err;
      }
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_kelurahan",
          entityId: String(row.id),
          action: "create",
          afterValue: {
            kode: row.kode,
            nama: row.nama,
            kodePos: row.kodePos,
            idCoreKecamatan: row.idCoreKecamatan,
          },
          actor: mutationActor(ctx),
        },
      ]);
      return {
        id: row.id,
        kode: row.kode,
        nama: row.nama,
        kodePos: row.kodePos,
        idCoreKecamatan: row.idCoreKecamatan,
        kecamatanNama: kecamatan.nama,
        version: row.version,
      };
    });
  }

  /** Ubah kelurahan — tanpa child: kode/parent bebas (prefix tetap);
   * `kodePos: null` menghapus, absen/"" mempertahankan. */
  async updateKelurahan(
    id: number,
    input: WilayahKelurahanUbah,
    ctx: MutationContext,
  ): Promise<WilayahKelurahanView> {
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertKelurahanAda(tx, id);
      this.tolakVersiBentrok("Kelurahan", row.kode, row.version, input.version);
      const idKecamatanTarget = input.idCoreKecamatan ?? row.idCoreKecamatan;
      const kecamatan = await this.repo.assertKecamatanAda(tx, idKecamatanTarget);
      const kodeBaru = input.kode ?? row.kode;
      this.tolakPrefixAnak("Kelurahan", kodeBaru, "kecamatan", kecamatan.kode);
      // undefined = tidak dikirim (pertahankan); null = hapus kode pos.
      const kodePosBaru = input.kodePos === undefined ? row.kodePos : input.kodePos;
      let updated: KelurahanRow | undefined;
      try {
        updated = await this.repo.updateKelurahan(tx, id, row.version, {
          kode: kodeBaru,
          nama: input.nama ?? row.nama,
          kodePos: kodePosBaru,
          idCoreKecamatan: idKecamatanTarget,
          version: row.version + 1,
          updatedAt: new Date(),
        });
      } catch (err) {
        if (kodePgWly(err) === "23505") {
          throw this.errDuplikat("Kelurahan", kodeBaru);
        }
        throw err;
      }
      if (!updated) {
        throw this.errVersi("Kelurahan", row.kode, row.version);
      }
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_kelurahan",
          entityId: String(id),
          action: "update",
          beforeValue: {
            kode: row.kode,
            nama: row.nama,
            kodePos: row.kodePos,
            idCoreKecamatan: row.idCoreKecamatan,
          },
          afterValue: {
            kode: updated.kode,
            nama: updated.nama,
            kodePos: updated.kodePos,
            idCoreKecamatan: updated.idCoreKecamatan,
            version: updated.version,
          },
          actor: mutationActor(ctx),
        },
      ]);
      return this.repo.muatKelurahanView(tx, id);
    });
  }

  /** Hapus lunak kelurahan — level daun (tanpa child): langsung boleh. */
  async deleteKelurahan(
    id: number,
    input: WilayahKelurahanHapus,
    ctx: MutationContext,
  ): Promise<{ ok: true }> {
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertKelurahanAda(tx, id);
      this.tolakVersiBentrok("Kelurahan", row.kode, row.version, input.version);
      const updated = await this.repo.softDeleteKelurahan(tx, id, row.version);
      if (!updated) {
        throw this.errVersi("Kelurahan", row.kode, row.version);
      }
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_kelurahan",
          entityId: String(id),
          action: "delete",
          beforeValue: { kode: row.kode, nama: row.nama },
          afterValue: { deleted: true, version: row.version + 1 },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      return { ok: true };
    });
  }

  /* -------------------------------------------------------------- */
  /* Internal — guard domain murni (pesanan validasi & pesan error)   */
  /* -------------------------------------------------------------- */

  /** Prefix kode anak WAJIB = kode induk (struktur Kepmendagri) — 422 WLY-001. */
  private tolakPrefixAnak(
    labelAnak: string,
    kodeAnak: string,
    labelInduk: string,
    kodeInduk: string,
  ): void {
    if (!kodeAnak.startsWith(kodeInduk)) {
      throw DomainError.unprocessable(
        `Kode ${labelAnak.toLowerCase()} '${kodeAnak}' harus diawali kode ${labelInduk} induk '${kodeInduk}' (WLY-001).`,
        KODE_ERROR_WLY.PARAM_TIDAK_SAH,
      );
    }
  }

  /** Versi kirim ≠ server — 409 WLY-002 (muat ulang lalu ulangi). */
  private tolakVersiBentrok(
    label: string,
    kode: string,
    versiServer: number,
    versiKirim: number,
  ): void {
    if (versiServer !== versiKirim) {
      throw this.errVersi(label, kode, versiServer, versiKirim);
    }
  }

  private errVersi(
    label: string,
    kode: string,
    versiServer: number,
    versiKirim?: number,
  ): DomainError {
    return DomainError.conflict(
      `Versi ${label.toLowerCase()} '${kode}' tidak cocok (server ${versiServer}${versiKirim !== undefined ? `, kirim ${versiKirim}` : ""}) — muat ulang lalu ulangi (WLY-002).`,
      KODE_ERROR_WLY.VERSI_BENTROK,
    );
  }

  /** Kode induk diubah padahal masih dipakai child — 422 WLY-001. */
  private tolakKodeDipakaiChild(
    label: string,
    kode: string,
    n: number,
    labelChild: string,
  ): void {
    throw DomainError.unprocessable(
      `Kode ${label.toLowerCase()} '${kode}' dipakai ${n} ${labelChild} — ubah child lebih dulu (WLY-001).`,
      KODE_ERROR_WLY.PARAM_TIDAK_SAH,
    );
  }

  private errDuplikat(label: string, kode: string): DomainError {
    return DomainError.conflict(
      `Kode ${label.toLowerCase()} '${kode}' sudah dipakai baris hidup lain (WLY-004).`,
      KODE_ERROR_WLY.KODE_DUPLIKAT,
    );
  }
}
