/**
 * Service TENANT (area system, ddl/22-core-tenants) — registry tenant
 * multi-tenant platform: `core_tenants` (kode lowercase unik, tier paket
 * PS1/PS2/PS3, status siklus hidup, kuota), keanggotaan pengguna
 * `core_users_tenants` (soft `dicabut_pada`, satu default per user), set
 * modul/fitur aktif tenant (`core_tenant_modules` / `core_tenant_features`),
 * settings jsonb per kategori (`core_tenant_settings`), dan riwayat aksi
 * append-only `core_tenant_events`.
 *
 * Konvensi modul system (pola datascope/roles):
 *   - error bisnis `DomainError` (VAL-400 / SYS-404 / SYS-409 / SYS-412);
 *   - trio + `version` di `core_tenants` utk optimistic locking If-Match
 *     (412 SYS-412 bila expectedVersion ≠ version terkini); SEMUA mutasi
 *     (termasuk REPLACE junction/settings/anggota) menaikkan version +1
 *     dan `updated_at = now()` di baris tenant induknya;
 *   - soft delete tenant (deleted_at) — daftar/detail selalu
 *     `deleted_at IS NULL`; keanggotaan soft via `dicabut_pada`;
 *   - audit trail `AuditService.append` + event `core_tenant_events` di
 *     SATU tx yang sama untuk tiap aksi penting;
 *   - PATCH umum TIDAK menulis event tenant (patch biasa) — audit saja.
 *
 * PROVISIONING: tenant baru lahir dengan status PROVISI; preset awal =
 * snapshot SEMUA modul global (`core_modules`, tanpa filter) + semua fitur
 * global aktif (`core_modules_features` milik modul enabled). Preset
 * PS1/PS2/PS3 otomatis menyusul (penyetelan kuota/fitur per tier belum
 * tersedia — saat ini seluruh katalog global di-copy per tenant).
 *
 * Scaffold: SEMUA query & mapping baris→view di `TenantsRepository`
 * (executor `Db | Tx` diteruskan — baca non-tx `this.db`, mutasi `tx`).
 * Service = orkestrasi murni: urutan validasi, `uow.withTransaction`,
 * repo + audit.append dalam tx yang sama; nilai INSERT/UPDATE (status
 * PROVISI, set parsial patch/transisi/tier, version +1, dicabut_pada)
 * dibangun di sini. TRANSISI_STATUS & AKSI_EVENT lahir di types/tenants-types
 * (aturan bentuk 9); pesanTransisi, dedupe kunci settings, trim kategori
 * tetap di service.
 * Urutan langkah, pesan & kode error VERBATIM dari service sebelum
 * ekstraksi repository.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import type {
  PaketTier,
  StatusTenant,
  TenantAksi,
  TenantCreate,
  TenantEventView,
  TenantFeatureSet,
  TenantMemberView,
  TenantMembersAdd,
  TenantModuleSet,
  TenantSettingsSet,
  TenantUpdate,
  TenantView,
} from "@nexierp/schemas";

import { parseIdParam, type MutationContext } from "@/modules/core/shared/views";
import {
  TenantsRepository,
  memberToView,
  tenantToView,
  type TenantFeatureRow,
  type TenantModuleRow,
  type TenantRow,
  type TenantSettingBaru,
  type TenantSettingRow as TenantSettingRowRepo,
  type UserTenantRow,
} from "@/modules/core/repositories/tenants/tenants.repository";
import {
  AKSI_EVENT,
  TRANSISI_STATUS,
  type TenantLifecycleAction,
} from "@/modules/core/types/tenants-types";

/**
 * Baris setting tenant (GET/PUT /:id/settings) — kontrak publik dengan
 * `nilai` WAJIB (kolom jsonb NOT NULL default {} — selalu ada pada baris
 * hasil). Tipe baris repo memakai `z.unknown()` sehingga kunci `nilai`
 * ter-infer opsional; override lokal mengembalikan kewajiban itu.
 */
type TenantSettingRow = TenantSettingRowRepo & { nilai: unknown };

@Injectable()
export class SystemTenantsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: TenantsRepository,
  ) {}

  /* -------------------------------------------------------------- */
  /* CRUD tenant                                                     */
  /* -------------------------------------------------------------- */

  /**
   * Daftar tenant paging (?page&limit&search&status&tier) — soft-delete
   * aware (`deleted_at IS NULL`); search menyasar kode + nama.
   */
  async list(
    params: {
      page: number;
      limit: number;
      search?: string;
      status?: StatusTenant;
      tier?: PaketTier;
    },
  ): Promise<{ rows: TenantView[]; total: number }> {
    return this.repo.listTenants(this.db, params);
  }

  /**
   * PROVISIO tenant baru — status awal PROVISI, kode lowercase unik di
   * antara baris hidup (409 SYS-409 bila dup). Dalam SATU tx: insert
   * tenant + PROVISIONING preset awal (snapshot modul & fitur global) +
   * event PROVISI + audit.
   */
  async create(input: TenantCreate, ctx: MutationContext): Promise<TenantView> {
    return this.uow.withTransaction(async (tx) => {
      const dup = await this.repo.findTenantKodeHidup(tx, input.kode);
      if (dup) {
        throw DomainError.conflict(
          `Kode tenant '${input.kode}' sudah dipakai tenant lain.`,
          "SYS-409",
        );
      }

      const inserted = await this.repo.insertTenant(tx, {
        kode: input.kode,
        nama: input.nama,
        paketTier: input.paketTier,
        status: "PROVISI",
        maxUsers: input.maxUsers ?? null,
        maxLokasi: input.maxLokasi ?? null,
        kontakEmail: input.kontakEmail ?? null,
        kontakTelepon: input.kontakTelepon ?? null,
      });

      // PROVISIONING — preset awal tenant: snapshot SEMUA modul global
      // (tanpa filter) dan semua fitur global enabled (aktif + modulnya
      // enabled). Preset PS1/PS2/PS3 otomatis menyusul (penyetelan per
      // tier belum ada — saat ini seluruh katalog global di-copy).
      const modules = await this.repo.listSemuaModulId(tx);
      if (modules.length > 0) {
        await this.repo.insertTenantModules(
          tx,
          modules.map((m) => ({ idCoreTenants: inserted.id, idCoreModules: m.id })),
        );
      }
      const features = await this.repo.listFiturGlobalAktifId(tx);
      if (features.length > 0) {
        await this.repo.insertTenantFeatures(
          tx,
          features.map((f) => ({ idCoreTenants: inserted.id, idCoreModulesFeatures: f.id })),
        );
      }

      await this.appendEvent(tx, inserted.id, "PROVISI", {
        kode: inserted.kode,
        nama: inserted.nama,
        paketTier: inserted.paketTier,
        presetModul: modules.length,
        presetFitur: features.length,
      }, ctx);

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_tenant",
          entityId: String(inserted.id),
          action: "create",
          afterValue: {
            kode: inserted.kode,
            nama: inserted.nama,
            paket_tier: inserted.paketTier,
            status: inserted.status,
            preset_modul: modules.length,
            preset_fitur: features.length,
          },
          actor: this.actorOf(ctx),
        },
      ]);

      return tenantToView(inserted);
    });
  }

  /** Detail satu tenant — 404 SYS-404 bila tidak ada / sudah terhapus. */
  async get(idRaw: string): Promise<TenantView> {
    const row = await this.repo.assertTenant(this.db, parseIdParam(idRaw));
    return tenantToView(row);
  }

  /**
   * PATCH umum (nama/kode/kuota/kontak) — If-Match `version` (412 SYS-412
   * bila stale); version naik 1 tiap edit. Patch umum TIDAK menulis event
   * tenant — jejak cukup lewat audit trail (before/after).
   */
  async update(
    idRaw: string,
    input: TenantUpdate,
    ctx: MutationContext,
    expectedVersion?: number,
  ): Promise<TenantView> {
    const id = parseIdParam(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertTenant(tx, id);
      this.ensureVersion(row.version, expectedVersion);

      const nextKode = input.kode ?? row.kode;
      if (nextKode !== row.kode) {
        const dup = await this.repo.findTenantKodeHidup(tx, nextKode);
        if (dup && dup.id !== id) {
          throw DomainError.conflict(
            `Kode tenant '${nextKode}' sudah dipakai tenant lain.`,
            "SYS-409",
          );
        }
      }

      const updated = await this.repo.updateTenantById(tx, id, {
        kode: nextKode,
        nama: input.nama ?? row.nama,
        paketTier: input.paketTier !== undefined ? input.paketTier : row.paketTier,
        maxUsers: input.maxUsers !== undefined ? input.maxUsers : row.maxUsers,
        maxLokasi: input.maxLokasi !== undefined ? input.maxLokasi : row.maxLokasi,
        kontakEmail: input.kontakEmail !== undefined ? input.kontakEmail : row.kontakEmail,
        kontakTelepon:
          input.kontakTelepon !== undefined ? input.kontakTelepon : row.kontakTelepon,
        version: row.version + 1,
        updatedAt: new Date(),
      });

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_tenant",
          entityId: String(id),
          action: "update",
          beforeValue: this.snapshotTenant(row),
          afterValue: this.snapshotTenant(updated),
          severity: "warning",
          actor: this.actorOf(ctx),
        },
      ]);
      return tenantToView(updated);
    });
  }

  /* -------------------------------------------------------------- */
  /* Siklus hidup (suspend / reactivate / close)                     */
  /* -------------------------------------------------------------- */

  /**
   * Aksi siklus hidup — transisi sah (sisanya 409 SYS-409 dengan pesan
   * jelas): PROVISI→AKTIF hanya via reactivate; AKTIF→DITANGGUHKAN
   * (suspend); DITANGGUHKAN→AKTIF (reactivate); AKTIF|DITANGGUHKAN→
   * DITUTUP (close, irreversibel — 409 bila sudah DITUTUP). Event
   * SUSPEND/REAKTIVASI/TUTUP membawa payload alasan.
   */
  async setAksi(
    idRaw: string,
    aksi: TenantLifecycleAction,
    input: TenantAksi,
    ctx: MutationContext,
  ): Promise<TenantView> {
    const id = parseIdParam(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertTenant(tx, id);
      const transisi = TRANSISI_STATUS[aksi][row.status];
      if (!transisi) {
        throw DomainError.conflict(this.pesanTransisi(aksi, row.status), "SYS-409");
      }

      const updated = await this.repo.updateTenantById(tx, id, {
        status: transisi,
        version: row.version + 1,
        updatedAt: new Date(),
      });

      await this.appendEvent(tx, id, AKSI_EVENT[aksi], {
        dari: row.status,
        ke: updated.status,
        alasan: input.alasan ?? null,
      }, ctx);

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_tenant",
          entityId: String(id),
          action: aksi,
          beforeValue: { status: row.status, version: row.version },
          afterValue: { status: updated.status, version: updated.version, alasan: input.alasan ?? null },
          // Penangguhan/penutupan berdampak luas — lebih dari sekadar info.
          severity: aksi === "reactivate" ? "info" : "warning",
          actor: this.actorOf(ctx),
        },
      ]);
      return tenantToView(updated);
    });
  }

  /** Ubah tier paket — If-Match `version`; event SET_TIER (dari → ke). */
  async setTier(
    idRaw: string,
    paketTier: PaketTier,
    ctx: MutationContext,
    expectedVersion?: number,
  ): Promise<TenantView> {
    const id = parseIdParam(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertTenant(tx, id);
      this.ensureVersion(row.version, expectedVersion);

      const updated = await this.repo.updateTenantById(tx, id, {
        paketTier,
        version: row.version + 1,
        updatedAt: new Date(),
      });

      await this.appendEvent(tx, id, "SET_TIER", {
        dari: row.paketTier,
        ke: updated.paketTier,
      }, ctx);

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_tenant",
          entityId: String(id),
          action: "set_tier",
          beforeValue: { paket_tier: row.paketTier, version: row.version },
          afterValue: { paket_tier: updated.paketTier, version: updated.version },
          severity: "warning",
          actor: this.actorOf(ctx),
        },
      ]);
      return tenantToView(updated);
    });
  }

  /* -------------------------------------------------------------- */
  /* Modul & fitur tenant                                            */
  /* -------------------------------------------------------------- */

  /**
   * Daftar modul registry + status aktif tenant (`aktif` = ada baris di
   * `core_tenant_modules`) — seluruh katalog global, aktif atau bukan,
   * agar FE bisa menampilkan checkbox lengkap.
   */
  async listModules(idRaw: string): Promise<{ rows: TenantModuleRow[] }> {
    const id = parseIdParam(idRaw);
    await this.repo.assertTenant(this.db, id);
    return { rows: await this.repo.listRowsModulTenant(this.db, id) };
  }

  /**
   * REPLACE set modul aktif tenant (semantik PUT role permissions) —
   * hapus junction tenant tsb, sisip payload (id modul wajib ada — 404).
   * Version tenant +1; event SET_MODUL (dari → ke).
   */
  async setModules(
    idRaw: string,
    input: TenantModuleSet,
    ctx: MutationContext,
  ): Promise<{ rows: TenantModuleRow[] }> {
    const id = parseIdParam(idRaw);
    const targetIds = [...new Set(input.idModules)];
    return this.uow.withTransaction(async (tx) => {
      await this.repo.assertTenant(tx, id);

      const before = await this.repo.listIdModulAktif(tx, id);
      if (targetIds.length > 0) {
        const found = await this.repo.listModulId(tx, targetIds);
        const foundIds = new Set(found.map((f) => f.id));
        const missing = targetIds.filter((mid) => !foundIds.has(mid));
        if (missing.length > 0) {
          throw DomainError.notFound(
            `Modul tidak ditemukan: ${missing.join(", ")}.`,
            "SYS-404",
          );
        }
      }

      await this.repo.deleteTenantModulesByTenant(tx, id);
      if (targetIds.length > 0) {
        await this.repo.insertTenantModules(
          tx,
          targetIds.map((idCoreModules) => ({ idCoreTenants: id, idCoreModules })),
        );
      }
      await this.repo.bumpVersionTenant(tx, id);

      const after = await this.repo.listIdModulAktif(tx, id);
      await this.appendEvent(tx, id, "SET_MODUL", { dari: before, ke: after }, ctx);
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_tenant_modul",
          entityId: String(id),
          action: "replace",
          beforeValue: { id_modules: before },
          afterValue: { id_modules: after },
          severity: "warning",
          actor: this.actorOf(ctx),
        },
      ]);

      return { rows: await this.repo.listRowsModulTenant(tx, id) };
    });
  }

  /**
   * Daftar fitur registry + status aktif tenant (`aktif` = ada baris di
   * `core_tenant_features`). `nama` = label dari description jsonb bila
   * berbentuk object berkolom `label`, fallback folder fitur.
   */
  async listFeatures(idRaw: string): Promise<{ rows: TenantFeatureRow[] }> {
    const id = parseIdParam(idRaw);
    await this.repo.assertTenant(this.db, id);
    return { rows: await this.repo.listRowsFiturTenant(this.db, id) };
  }

  /**
   * REPLACE set fitur aktif tenant — semantik setModules (404 bila ada id
   * fitur yang tak dikenal); version tenant +1; event SET_FITUR.
   */
  async setFeatures(
    idRaw: string,
    input: TenantFeatureSet,
    ctx: MutationContext,
  ): Promise<{ rows: TenantFeatureRow[] }> {
    const id = parseIdParam(idRaw);
    const targetIds = [...new Set(input.idFeatures)];
    return this.uow.withTransaction(async (tx) => {
      await this.repo.assertTenant(tx, id);

      const before = await this.repo.listIdFiturAktif(tx, id);
      if (targetIds.length > 0) {
        const found = await this.repo.listFiturId(tx, targetIds);
        const foundIds = new Set(found.map((f) => f.id));
        const missing = targetIds.filter((fid) => !foundIds.has(fid));
        if (missing.length > 0) {
          throw DomainError.notFound(
            `Fitur tidak ditemukan: ${missing.join(", ")}.`,
            "SYS-404",
          );
        }
      }

      await this.repo.deleteTenantFeaturesByTenant(tx, id);
      if (targetIds.length > 0) {
        await this.repo.insertTenantFeatures(
          tx,
          targetIds.map((idCoreModulesFeatures) => ({ idCoreTenants: id, idCoreModulesFeatures })),
        );
      }
      await this.repo.bumpVersionTenant(tx, id);

      const after = await this.repo.listIdFiturAktif(tx, id);
      await this.appendEvent(tx, id, "SET_FITUR", { dari: before, ke: after }, ctx);
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_tenant_fitur",
          entityId: String(id),
          action: "replace",
          beforeValue: { id_features: before },
          afterValue: { id_features: after },
          severity: "warning",
          actor: this.actorOf(ctx),
        },
      ]);

      return { rows: await this.repo.listRowsFiturTenant(tx, id) };
    });
  }

  /* -------------------------------------------------------------- */
  /* Settings per kategori                                           */
  /* -------------------------------------------------------------- */

  /** Daftar setting tenant (urut kategori, kunci) — opsional filter kategori. */
  async listSettings(idRaw: string, kategori?: string): Promise<{ rows: TenantSettingRow[] }> {
    const id = parseIdParam(idRaw);
    await this.repo.assertTenant(this.db, id);
    // `nilai` jsonb NOT NULL — selalu ada pada baris hasil (lihat TenantSettingRow).
    return {
      rows: (await this.repo.listRowsSettingsTenant(this.db, id, kategori?.trim())) as TenantSettingRow[],
    };
  }

  /**
   * REPLACE settings SATU kategori (semantik PUT role permissions) — hapus
   * seluruh entri (tenant, kategori) lalu sisip payload (duplikat `kunci`
   * dalam payload: nilai terakhir yang menang). Version tenant +1; event
   * SET_PENGATURAN.
   */
  async setSettings(
    idRaw: string,
    input: TenantSettingsSet,
    ctx: MutationContext,
  ): Promise<{ rows: TenantSettingRow[] }> {
    const id = parseIdParam(idRaw);
    // Dedupe kunci dalam payload — entri terakhir menang (idempoten).
    const entri = new Map<string, unknown>();
    for (const e of input.entri) entri.set(e.kunci, e.nilai);
    return this.uow.withTransaction(async (tx) => {
      await this.repo.assertTenant(tx, id);

      const before = await this.repo.listKunciSettingsTenant(tx, id, input.kategori);
      await this.repo.deleteTenantSettingsKategori(tx, id, input.kategori);
      await this.repo.insertTenantSettings(
        tx,
        [...entri.entries()].map(([kunci, nilai]) => ({
          idCoreTenants: id,
          kategori: input.kategori,
          kunci,
          nilai: (nilai ?? {}) as TenantSettingBaru["nilai"],
        })),
      );
      await this.repo.bumpVersionTenant(tx, id);

      const after = [...entri.keys()].sort();
      await this.appendEvent(tx, id, "SET_PENGATURAN", {
        kategori: input.kategori,
        dari: before,
        ke: after,
      }, ctx);
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_tenant_pengaturan",
          entityId: String(id),
          action: "set_settings",
          beforeValue: { kategori: input.kategori, kunci: before },
          afterValue: { kategori: input.kategori, kunci: after },
          severity: "warning",
          actor: this.actorOf(ctx),
        },
      ]);

      // `nilai` jsonb NOT NULL — selalu ada pada baris hasil (lihat TenantSettingRow).
      return {
        rows: (await this.repo.listRowsSettingsTenant(tx, id, input.kategori)) as TenantSettingRow[],
      };
    });
  }

  /* -------------------------------------------------------------- */
  /* Keanggotaan (core_users_tenants)                                */
  /* -------------------------------------------------------------- */

  /** Daftar anggota AKTIF (dicabut_pada NULL) + jumlah — port switcher FE. */
  async listMembers(idRaw: string): Promise<{ rows: TenantMemberView[]; total: number }> {
    const id = parseIdParam(idRaw);
    await this.repo.assertTenant(this.db, id);
    const rows = await this.repo.listRowsAnggotaAktif(this.db, id);
    return { rows, total: rows.length };
  }

  /* -------------------------------------------------------------- */
  /* Riwayat event (core_tenant_events) — append-only, terbaru dulu   */
  /* -------------------------------------------------------------- */

  /** Riwayat event tenant (tab Riwayat FE) — urut terbaru dulu. */
  async listEvents(idRaw: string): Promise<{ rows: TenantEventView[] }> {
    const id = parseIdParam(idRaw);
    await this.repo.assertTenant(this.db, id);
    return { rows: await this.repo.listRowsEventTenant(this.db, id) };
  }

  /**
   * Tambah anggota — dup aktif → 409; baris lama yang pernah dicabut
   * (dicabut_pada terisi) diaktifkan kembali (dicabut_pada=NULL,
   * isDefault sesuai payload). isDefault=true mengosongkan default
   * keanggotaan lain user itu (satu default tenant per user). Event
   * SET_ANGGOTA.
   */
  async addMember(
    idRaw: string,
    input: TenantMembersAdd,
    ctx: MutationContext,
  ): Promise<TenantMemberView> {
    const id = parseIdParam(idRaw);
    return this.uow.withTransaction(async (tx) => {
      await this.repo.assertTenant(tx, id);
      await this.repo.assertUserExists(tx, input.idCoreUsers);

      const existing = await this.repo.findAnggotaTenant(tx, id, input.idCoreUsers);
      if (existing && existing.dicabutPada == null) {
        throw DomainError.conflict(
          `User id ${input.idCoreUsers} sudah menjadi anggota aktif tenant ini.`,
          "SYS-409",
        );
      }

      let row: UserTenantRow;
      if (existing) {
        // REAKTIVASI keanggotaan lama — dicabut_pada dikosongkan kembali.
        row = await this.repo.updateTenantMemberById(tx, existing.id, {
          dicabutPada: null,
          isDefault: input.isDefault,
        });
      } else {
        row = await this.repo.insertTenantMember(tx, {
          idCoreTenants: id,
          idCoreUsers: input.idCoreUsers,
          isDefault: input.isDefault,
        });
      }

      if (input.isDefault) await this.repo.clearDefaultLain(tx, input.idCoreUsers, row.id);
      await this.repo.bumpVersionTenant(tx, id);

      await this.appendEvent(tx, id, "SET_ANGGOTA", {
        aksi: existing ? "reaktivasi" : "tambah",
        idCoreUsers: input.idCoreUsers,
        isDefault: input.isDefault,
      }, ctx);
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_tenant_anggota",
          entityId: String(id),
          action: existing ? "reactivate_member" : "add_member",
          afterValue: { id_core_users: input.idCoreUsers, is_default: input.isDefault },
          actor: this.actorOf(ctx),
        },
      ]);

      return memberToView(await this.repo.lengkapiAnggotaDenganUser(tx, row));
    });
  }

  /**
   * Set keanggotaan (tenant, :userId) sebagai DEFAULT user itu — default
   * lain milik user tsb dikosongkan (satu default tenant per user). 404
   * bila tidak ada keanggotaan aktif. Event SET_ANGGOTA.
   */
  async setMemberDefault(
    idRaw: string,
    userIdRaw: string,
    ctx: MutationContext,
  ): Promise<TenantMemberView> {
    const id = parseIdParam(idRaw);
    const userId = parseIdParam(userIdRaw, "userId");
    return this.uow.withTransaction(async (tx) => {
      await this.repo.assertTenant(tx, id);
      const row = await this.repo.assertAnggotaAktif(tx, id, userId);

      const updated = await this.repo.updateTenantMemberById(tx, row.id, { isDefault: true });
      await this.repo.clearDefaultLain(tx, userId, updated.id);
      await this.repo.bumpVersionTenant(tx, id);

      await this.appendEvent(tx, id, "SET_ANGGOTA", {
        aksi: "set_default",
        idCoreUsers: userId,
      }, ctx);
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_tenant_anggota",
          entityId: String(id),
          action: "set_default_member",
          afterValue: { id_core_users: userId, is_default: true },
          actor: this.actorOf(ctx),
        },
      ]);

      return memberToView(await this.repo.lengkapiAnggotaDenganUser(tx, updated));
    });
  }

  /**
   * Cabut anggota (SOFT — dicabut_pada=now()) — 409 bila dia anggota
   * AKTIF terakhir (tenant wajib punya ≥1 anggota aktif). Default
   * keanggotaan yang dicabut ikut dikosongkan agar invariant "default
   * selalu pada keanggotaan aktif" terjaga. Event SET_ANGGOTA.
   */
  async removeMember(
    idRaw: string,
    userIdRaw: string,
    ctx: MutationContext,
  ): Promise<{ ok: true }> {
    const id = parseIdParam(idRaw);
    const userId = parseIdParam(userIdRaw, "userId");
    await this.uow.withTransaction(async (tx) => {
      await this.repo.assertTenant(tx, id);
      const row = await this.repo.assertAnggotaAktif(tx, id, userId);

      const lainnya = await this.repo.countAnggotaAktifLain(tx, id, userId);
      if (lainnya === 0) {
        throw DomainError.conflict(
          "Tidak bisa mencabut anggota terakhir — tenant wajib punya minimal satu anggota aktif.",
          "SYS-409",
        );
      }

      await this.repo.updateTenantMemberById(tx, row.id, {
        dicabutPada: new Date(),
        isDefault: false,
      });
      await this.repo.bumpVersionTenant(tx, id);

      await this.appendEvent(tx, id, "SET_ANGGOTA", {
        aksi: "cabut",
        idCoreUsers: userId,
      }, ctx);
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_tenant_anggota",
          entityId: String(id),
          action: "revoke_member",
          beforeValue: { id_core_users: userId, is_default: row.isDefault },
          severity: "warning",
          actor: this.actorOf(ctx),
        },
      ]);
    });
    return { ok: true };
  }

  /* -------------------------------------------------------------- */
  /* Konteks tenant user saat ini                                    */
  /* -------------------------------------------------------------- */

  /**
   * Tenant milik user SAAT INI (dari JWT) — baris core_users_tenants
   * aktif (dicabut_pada NULL) bergabung core_tenants hidup
   * (deleted_at NULL); sumber switcher tenant FE. Integrasi JWT/sesi
   * lanjutan TIDAK menyentuh auth di sini.
   */
  async context(userId: number): Promise<{
    rows: { idTenant: number; kode: string; nama: string; status: StatusTenant; isDefault: boolean }[];
  }> {
    // Default user tampil paling atas, sisanya stabil by kode.
    return { rows: await this.repo.listTenantContextUser(this.db, userId) };
  }

  /* -------------------------------------------------------------- */
  /* Internal                                                        */
  /* -------------------------------------------------------------- */

  /** Aktor audit dari konteks mutasi (pola mutationActor rbac.views). */
  private actorOf(ctx: MutationContext) {
    return {
      idCoreUsers: ctx.actor?.id ?? null,
      actorName: ctx.actor?.username ?? "system",
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    };
  }

  /** Ringkasan tenant untuk audit before/after. */
  private snapshotTenant(row: TenantRow) {
    return {
      kode: row.kode,
      nama: row.nama,
      paket_tier: row.paketTier,
      status: row.status,
      max_users: row.maxUsers,
      max_lokasi: row.maxLokasi,
      kontak_email: row.kontakEmail,
      kontak_telepon: row.kontakTelepon,
      version: row.version,
    };
  }

  /** Tulis satu baris event tenant (append-only) — tx sama dengan mutasi. */
  private async appendEvent(
    tx: Tx,
    idCoreTenants: number,
    aksi: string,
    payload: Record<string, unknown>,
    ctx: MutationContext,
  ): Promise<void> {
    await this.repo.insertTenantEvent(tx, {
      idCoreTenants,
      aksi,
      payload,
      idCoreUsers: ctx.actor?.id ?? null,
    });
  }

  /** 412 SYS-412 bila If-Match diberikan dan version tidak cocok. */
  private ensureVersion(current: number, expected?: number): void {
    if (expected !== undefined && expected !== current) {
      throw DomainError.of(
        "SYS-412",
        412,
        `Resource sudah diubah pihak lain — If-Match (${expected}) ≠ version terkini (${current}).`,
      );
    }
  }

  /** Pesan 409 transisi ilegal — jelas dan menyebut status sekarang. */
  private pesanTransisi(aksi: TenantLifecycleAction, status: StatusTenant): string {
    if (aksi === "close") {
      if (status === "DITUTUP") {
        return "Tenant sudah DITUTUP — penutupan bersifat irreversibel.";
      }
      if (status === "PROVISI") {
        return "Tenant masih PROVISI — lakukan reaktivasi (aktifkan) lebih dulu sebelum penutupan.";
      }
    }
    if (aksi === "suspend" && status === "DITANGGUHKAN") {
      return "Tenant sudah DITANGGUHKAN — tidak ada yang perlu ditangguhkan lagi.";
    }
    if (aksi === "suspend" && status === "DITUTUP") {
      return "Tenant sudah DITUTUP — status tidak bisa diubah lagi.";
    }
    if (aksi === "reactivate" && status === "AKTIF") {
      return "Tenant sudah AKTIF — reaktivasi tidak diperlukan.";
    }
    if (aksi === "reactivate" && status === "DITUTUP") {
      return "Tenant sudah DITUTUP — penutupan irreversibel, tidak bisa diaktifkan kembali.";
    }
    return `Transisi '${aksi}' tidak sah dari status ${status}.`;
  }
}
