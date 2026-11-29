/**
 * TenantsRepository — SATU-SATUNYA pengguna schema Drizzle fitur TENANTS
 * modul CORE (registry tenant multi-tenant platform, ddl/22-core-tenants):
 * `core_tenants` (list/paging, insert, patch/transisi siklus hidup via set
 * pemanggil, bump version), junction `core_tenant_modules` /
 * `core_tenant_features` (insert preset + REPLACE set aktif), settings
 * jsonb per kategori `core_tenant_settings` (REPLACE), riwayat append-only
 * `core_tenant_events`, keanggotaan `core_users_tenants` (soft
 * `dicabut_pada`, satu default per user) + katalog global `core_modules` /
 * `core_modules_features` (snapshot PROVISIONING & validasi id REPLACE) dan
 * identitas `core_users` (JOIN anggota/event).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (mutasi: repo + event + audit dalam SATU
 * tx) atau `this.db` untuk baca non-transaksi. Nilai INSERT/UPDATE (kolom
 * bisnis — status awal, version +1, dicabut_pada, dsb.) dibangun service;
 * query & mapping BARIS → VIEW di sini (kontrak VIEW = `@nexierp/schemas`
 * core/tenants + baris katalog dari `types/tenants-types`). Query verbatim
 * dari system-tenants.service.ts — tanpa perubahan semantik.
 */
import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { z } from "zod";

import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import {
  coreModules,
  coreModulesFeatures,
  coreTenantEvents,
  coreTenantFeatures,
  coreTenantModules,
  coreTenantSettings,
  coreTenants,
  coreUsers,
  coreUsersTenants,
  type TenantEventPayload,
} from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type {
  StatusTenant,
  TenantEventView,
  TenantMemberView,
  TenantView,
} from "@nexierp/schemas";

import {
  tenantFeatureRowSchema,
  tenantListQuerySchema,
  tenantModuleRowSchema,
  tenantSettingRowSchema,
} from "@/modules/core/types/tenants-types";

/* ------------------------------------------------------------------ */
/* Tipe baris & input (dipakai service via type import)                */
/* ------------------------------------------------------------------ */

/** Baris mentah core_tenants (dipakai service — audit/pembanding version). */
export type TenantRow = typeof coreTenants.$inferSelect;
/** Baris mentah core_users_tenants (keanggotaan). */
export type UserTenantRow = typeof coreUsersTenants.$inferSelect;
/** Nilai insert core_tenants (dibangun service — status PROVISI di sana). */
export type TenantBaru = typeof coreTenants.$inferInsert;
/** Nilai update core_tenants (set parsial dibangun service — patch/transisi/tier). */
export type TenantUbahSet = Partial<typeof coreTenants.$inferInsert>;
/** Nilai insert core_tenant_modules. */
export type TenantModulBaru = typeof coreTenantModules.$inferInsert;
/** Nilai insert core_tenant_features. */
export type TenantFiturBaru = typeof coreTenantFeatures.$inferInsert;
/** Nilai insert core_tenant_settings (nilai TenantSettingValue dibangun service). */
export type TenantSettingBaru = typeof coreTenantSettings.$inferInsert;
/** Nilai insert core_tenant_events (aksi+payload+aktor dibangun service). */
export type TenantEventBaru = typeof coreTenantEvents.$inferInsert;
/** Nilai insert core_users_tenants. */
export type TenantAnggotaBaru = typeof coreUsersTenants.$inferInsert;
/** Nilai update core_users_tenants (reaktivasi / set default / cabut). */
export type TenantAnggotaUbahSet = Partial<typeof coreUsersTenants.$inferInsert>;

/** Query daftar tenant (paging + filter search/status/tier) — kontrak types/tenants-types. */
export type TenantListQuery = z.infer<typeof tenantListQuerySchema>;
/** Baris katalog modul tenant (GET/PUT /:id/modules) — kontrak types/tenants-types. */
export type TenantModuleRow = z.infer<typeof tenantModuleRowSchema>;
/** Baris katalog fitur tenant (GET/PUT /:id/features) — kontrak types/tenants-types. */
export type TenantFeatureRow = z.infer<typeof tenantFeatureRowSchema>;
/** Baris setting tenant (GET/PUT /:id/settings) — kontrak types/tenants-types. */
export type TenantSettingRow = z.infer<typeof tenantSettingRowSchema>;

/** Nilai enum pg — pembanding filter query (list ?status&tier). */
type StatusTenantValue = (typeof coreTenants.status.enumValues)[number];
type PaketTierValue = (typeof coreTenants.paketTier.enumValues)[number];

/** Baris konteks tenant user (switcher FE) — default dulu, sisanya by kode. */
export type TenantContextRow = {
  idTenant: number;
  kode: string;
  nama: string;
  status: StatusTenant;
  isDefault: boolean;
};

/** Baris keanggotaan + identitas user (JOIN core_users) — input mapper view. */
export type MemberRowWithUser = Pick<
  UserTenantRow,
  "idCoreUsers" | "isDefault" | "dicabutPada"
> & { username: string; nama: string };

/** Baris event tenant (JOIN core_users utk aktor) — input mapper view. */
type TenantEventRowWithAktor = {
  id: number;
  aksi: string;
  payload: TenantEventPayload;
  aktor: string | null;
  createdAt: Date;
};

/* ------------------------------------------------------------------ */
/* Mapper baris → view                                                 */
/* ------------------------------------------------------------------ */

/** Mapper baris core_tenants → view `tenantViewSchema` (waktu ISO-8601). */
export function tenantToView(row: TenantRow): TenantView {
  return {
    id: row.id,
    entityId: row.entityId,
    kode: row.kode,
    nama: row.nama,
    paketTier: row.paketTier,
    status: row.status,
    maxUsers: row.maxUsers,
    maxLokasi: row.maxLokasi,
    kontakEmail: row.kontakEmail,
    kontakTelepon: row.kontakTelepon,
    versiSkema: row.versiSkema,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

/** Mapper baris keanggotaan (JOIN core_users) → view `tenantMemberViewSchema`. */
export function memberToView(row: MemberRowWithUser): TenantMemberView {
  return {
    idCoreUsers: row.idCoreUsers,
    username: row.username,
    nama: row.nama,
    isDefault: row.isDefault,
    dicabutPada: row.dicabutPada ? row.dicabutPada.toISOString() : null,
  };
}

/** Mapper baris event (JOIN core_users) → view `tenantEventViewSchema`. */
function toTenantEventView(row: TenantEventRowWithAktor): TenantEventView {
  return {
    id: row.id,
    aksi: row.aksi,
    payload: row.payload,
    aktor: row.aktor ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class TenantsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — daftar / detail / dup kode / konteks user                  */
  /* ================================================================ */

  /**
   * Daftar tenant paging (?page&limit&search&status&tier) — soft-delete
   * aware (`deleted_at IS NULL`); search menyasar kode + nama.
   */
  async listTenants(
    exec: Db | Tx,
    params: TenantListQuery,
  ): Promise<{ rows: TenantView[]; total: number }> {
    const conds: SQL[] = [isNull(coreTenants.deletedAt)];
    const term = params.search?.trim();
    if (term) {
      const q = `%${term}%`;
      const like = or(ilike(coreTenants.kode, q), ilike(coreTenants.nama, q));
      if (like) conds.push(like);
    }
    if (params.status) conds.push(eq(coreTenants.status, params.status as StatusTenantValue));
    if (params.tier) conds.push(eq(coreTenants.paketTier, params.tier as PaketTierValue));
    const where = and(...conds);

    const rows = await exec
      .select()
      .from(coreTenants)
      .where(where)
      .orderBy(asc(coreTenants.id))
      .limit(params.limit)
      .offset((params.page - 1) * params.limit);

    const [totalRow] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(coreTenants)
      .where(where);

    return { rows: rows.map(tenantToView), total: totalRow?.total ?? 0 };
  }

  /** Tenant hidup wajib ada — fail 404 SYS-404 bila tidak ada / terhapus. */
  async assertTenant(exec: Db | Tx, id: number): Promise<TenantRow> {
    const [row] = await exec
      .select()
      .from(coreTenants)
      .where(and(eq(coreTenants.id, id), isNull(coreTenants.deletedAt)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(`Tenant id ${id} tidak ditemukan.`, "SYS-404");
    }
    return row;
  }

  /** Tenant hidup by kode (cek duplikat provisio/patch) — null bila absen. */
  async findTenantKodeHidup(exec: Db | Tx, kode: string): Promise<{ id: number } | null> {
    const [dup] = await exec
      .select({ id: coreTenants.id })
      .from(coreTenants)
      .where(and(eq(coreTenants.kode, kode), isNull(coreTenants.deletedAt)))
      .limit(1);
    return dup ?? null;
  }

  /**
   * Tenant milik user SAAT INI (dari JWT) — baris core_users_tenants
   * aktif (dicabut_pada NULL) bergabung core_tenants hidup
   * (deleted_at NULL); sumber switcher tenant FE. Default user tampil
   * paling atas, sisanya stabil by kode.
   */
  async listTenantContextUser(exec: Db | Tx, userId: number): Promise<TenantContextRow[]> {
    const rows = await exec
      .select({
        idTenant: coreTenants.id,
        kode: coreTenants.kode,
        nama: coreTenants.nama,
        status: coreTenants.status,
        isDefault: coreUsersTenants.isDefault,
      })
      .from(coreUsersTenants)
      .innerJoin(coreTenants, eq(coreTenants.id, coreUsersTenants.idCoreTenants))
      .where(
        and(
          eq(coreUsersTenants.idCoreUsers, userId),
          isNull(coreTenants.deletedAt),
          isNull(coreUsersTenants.dicabutPada),
        ),
      )
      .orderBy(desc(coreUsersTenants.isDefault), asc(coreTenants.kode));
    return rows;
  }

  /* ================================================================ */
  /* Tulis — tenant                                                    */
  /* ================================================================ */

  /** Insert tenant baru → baris lengkap (status/kolom bisnis dibangun service). */
  async insertTenant(exec: Db | Tx, nilai: TenantBaru): Promise<TenantRow> {
    const [row] = await exec.insert(coreTenants).values(nilai).returning();
    return row;
  }

  /** Update tenant by id — set dibangun pemanggil (patch/transisi/tier, version +1 di sana). */
  async updateTenantById(exec: Db | Tx, id: number, set: TenantUbahSet): Promise<TenantRow> {
    const [row] = await exec
      .update(coreTenants)
      .set(set)
      .where(eq(coreTenants.id, id))
      .returning();
    return row;
  }

  /** Naikkan version +1 + updatedAt tenant (semua mutasi sub-resource). */
  async bumpVersionTenant(exec: Db | Tx, id: number): Promise<void> {
    await exec
      .update(coreTenants)
      .set({ version: sql`${coreTenants.version} + 1`, updatedAt: new Date() })
      .where(eq(coreTenants.id, id));
  }

  /* ================================================================ */
  /* Katalog global — snapshot PROVISIONING & validasi id REPLACE      */
  /* ================================================================ */

  /** Id SEMUA modul global (tanpa filter) — snapshot preset awal tenant. */
  async listSemuaModulId(exec: Db | Tx): Promise<{ id: number }[]> {
    return exec.select({ id: coreModules.id }).from(coreModules);
  }

  /** Id fitur global aktif (aktif + modulnya enabled) — snapshot preset awal. */
  async listFiturGlobalAktifId(exec: Db | Tx): Promise<{ id: number }[]> {
    return exec
      .select({ id: coreModulesFeatures.id })
      .from(coreModulesFeatures)
      .innerJoin(coreModules, eq(coreModules.id, coreModulesFeatures.idCoreModules))
      .where(and(eq(coreModulesFeatures.isActive, true), eq(coreModules.enabled, true)));
  }

  /** Id modul katalog by set id — validasi REPLACE setModules (absen = 404 di service). */
  async listModulId(exec: Db | Tx, ids: number[]): Promise<{ id: number }[]> {
    return exec
      .select({ id: coreModules.id })
      .from(coreModules)
      .where(inArray(coreModules.id, ids));
  }

  /** Id fitur katalog by set id — validasi REPLACE setFeatures (absen = 404 di service). */
  async listFiturId(exec: Db | Tx, ids: number[]): Promise<{ id: number }[]> {
    return exec
      .select({ id: coreModulesFeatures.id })
      .from(coreModulesFeatures)
      .where(inArray(coreModulesFeatures.id, ids));
  }

  /* ================================================================ */
  /* Junction modul tenant (core_tenant_modules)                       */
  /* ================================================================ */

  /** Sisip modul aktif tenant — onConflictDoNothing (preset idempoten & REPLACE). */
  async insertTenantModules(exec: Db | Tx, nilai: TenantModulBaru[]): Promise<void> {
    await exec.insert(coreTenantModules).values(nilai).onConflictDoNothing();
  }

  /** Hapus seluruh set modul tenant (langkah REPLACE semantik PUT). */
  async deleteTenantModulesByTenant(exec: Db | Tx, idCoreTenants: number): Promise<void> {
    await exec.delete(coreTenantModules).where(eq(coreTenantModules.idCoreTenants, idCoreTenants));
  }

  /** Id modul aktif tenant (urut) — payload event SET_MODUL. */
  async listIdModulAktif(exec: Db | Tx, id: number): Promise<number[]> {
    const rows = await exec
      .select({ id: coreTenantModules.idCoreModules })
      .from(coreTenantModules)
      .where(eq(coreTenantModules.idCoreTenants, id))
      .orderBy(asc(coreTenantModules.idCoreModules));
    return rows.map((r) => r.id);
  }

  /** Baris modul registry + flag aktif tenant (`aktif` = ada baris junction). */
  async listRowsModulTenant(exec: Db | Tx, id: number): Promise<TenantModuleRow[]> {
    return exec
      .select({
        id: coreModules.id,
        key: coreModules.key,
        nama: coreModules.name,
        aktif: sql<boolean>`${coreTenantModules.idCoreModules} IS NOT NULL`,
      })
      .from(coreModules)
      .leftJoin(
        coreTenantModules,
        and(
          eq(coreTenantModules.idCoreModules, coreModules.id),
          eq(coreTenantModules.idCoreTenants, id),
        ),
      )
      .orderBy(asc(coreModules.id));
  }

  /* ================================================================ */
  /* Junction fitur tenant (core_tenant_features)                      */
  /* ================================================================ */

  /** Sisip fitur aktif tenant — onConflictDoNothing (preset idempoten & REPLACE). */
  async insertTenantFeatures(exec: Db | Tx, nilai: TenantFiturBaru[]): Promise<void> {
    await exec.insert(coreTenantFeatures).values(nilai).onConflictDoNothing();
  }

  /** Hapus seluruh set fitur tenant (langkah REPLACE semantik PUT). */
  async deleteTenantFeaturesByTenant(exec: Db | Tx, idCoreTenants: number): Promise<void> {
    await exec
      .delete(coreTenantFeatures)
      .where(eq(coreTenantFeatures.idCoreTenants, idCoreTenants));
  }

  /** Id fitur aktif tenant (urut) — payload event SET_FITUR. */
  async listIdFiturAktif(exec: Db | Tx, id: number): Promise<number[]> {
    const rows = await exec
      .select({ id: coreTenantFeatures.idCoreModulesFeatures })
      .from(coreTenantFeatures)
      .where(eq(coreTenantFeatures.idCoreTenants, id))
      .orderBy(asc(coreTenantFeatures.idCoreModulesFeatures));
    return rows.map((r) => r.id);
  }

  /**
   * Baris fitur registry + flag aktif tenant (`nama` = label dari
   * description jsonb bila berbentuk object berkolom `label`, fallback
   * folder fitur).
   */
  async listRowsFiturTenant(exec: Db | Tx, id: number): Promise<TenantFeatureRow[]> {
    const folder = coreModulesFeatures.featuresFolder;
    return exec
      .select({
        id: coreModulesFeatures.id,
        moduleKey: coreModules.key,
        key: folder,
        nama: sql<string>`coalesce(
          case when jsonb_typeof(${coreModulesFeatures.description}) = 'object'
               then ${coreModulesFeatures.description} ->> 'label' end,
          ${folder}
        )`,
        aktif: sql<boolean>`${coreTenantFeatures.idCoreModulesFeatures} IS NOT NULL`,
      })
      .from(coreModulesFeatures)
      .innerJoin(coreModules, eq(coreModules.id, coreModulesFeatures.idCoreModules))
      .leftJoin(
        coreTenantFeatures,
        and(
          eq(coreTenantFeatures.idCoreModulesFeatures, coreModulesFeatures.id),
          eq(coreTenantFeatures.idCoreTenants, id),
        ),
      )
      .orderBy(asc(coreModulesFeatures.id));
  }

  /* ================================================================ */
  /* Settings tenant (core_tenant_settings)                            */
  /* ================================================================ */

  /** Baris setting tenant (opsional satu kategori) — hasil GET & PUT settings. */
  async listRowsSettingsTenant(
    exec: Db | Tx,
    id: number,
    kategori?: string,
  ): Promise<TenantSettingRow[]> {
    return exec
      .select({
        kategori: coreTenantSettings.kategori,
        kunci: coreTenantSettings.kunci,
        nilai: coreTenantSettings.nilai,
      })
      .from(coreTenantSettings)
      .where(
        and(
          eq(coreTenantSettings.idCoreTenants, id),
          kategori ? eq(coreTenantSettings.kategori, kategori) : undefined,
        ),
      )
      .orderBy(asc(coreTenantSettings.kategori), asc(coreTenantSettings.kunci));
  }

  /** Hapus seluruh entri SATU kategori settings tenant (langkah REPLACE). */
  async deleteTenantSettingsKategori(
    exec: Db | Tx,
    idCoreTenants: number,
    kategori: string,
  ): Promise<void> {
    await exec
      .delete(coreTenantSettings)
      .where(
        and(
          eq(coreTenantSettings.idCoreTenants, idCoreTenants),
          eq(coreTenantSettings.kategori, kategori),
        ),
      );
  }

  /** Sisip entri settings (dedupe kunci & cast nilai di service — entri terakhir menang). */
  async insertTenantSettings(exec: Db | Tx, nilai: TenantSettingBaru[]): Promise<void> {
    await exec.insert(coreTenantSettings).values(nilai);
  }

  /** Kunci setting satu kategori (urut) — payload event SET_PENGATURAN. */
  async listKunciSettingsTenant(
    exec: Db | Tx,
    id: number,
    kategori: string,
  ): Promise<string[]> {
    const rows = await exec
      .select({ kunci: coreTenantSettings.kunci })
      .from(coreTenantSettings)
      .where(
        and(
          eq(coreTenantSettings.idCoreTenants, id),
          eq(coreTenantSettings.kategori, kategori),
        ),
      )
      .orderBy(asc(coreTenantSettings.kunci));
    return rows.map((r) => r.kunci);
  }

  /* ================================================================ */
  /* Event tenant (core_tenant_events — append-only)                   */
  /* ================================================================ */

  /** Tulis satu baris event tenant (append-only) — tx sama dengan mutasi. */
  async insertTenantEvent(exec: Db | Tx, nilai: TenantEventBaru): Promise<void> {
    await exec.insert(coreTenantEvents).values(nilai);
  }

  /** Riwayat event tenant (tab Riwayat FE) — urut terbaru dulu, JOIN aktor. */
  async listRowsEventTenant(exec: Db | Tx, id: number): Promise<TenantEventView[]> {
    const rows = await exec
      .select({
        id: coreTenantEvents.id,
        aksi: coreTenantEvents.aksi,
        payload: coreTenantEvents.payload,
        aktor: coreUsers.name,
        createdAt: coreTenantEvents.createdAt,
      })
      .from(coreTenantEvents)
      .leftJoin(coreUsers, eq(coreUsers.id, coreTenantEvents.idCoreUsers))
      .where(eq(coreTenantEvents.idCoreTenants, id))
      .orderBy(desc(coreTenantEvents.id));
    return rows.map(toTenantEventView);
  }

  /* ================================================================ */
  /* Keanggotaan (core_users_tenants)                                  */
  /* ================================================================ */

  /** Baris keanggotaan (tenant, user) apa pun statusnya — null bila absen. */
  async findAnggotaTenant(
    exec: Db | Tx,
    idCoreTenants: number,
    idCoreUsers: number,
  ): Promise<UserTenantRow | null> {
    const [existing] = await exec
      .select()
      .from(coreUsersTenants)
      .where(
        and(
          eq(coreUsersTenants.idCoreTenants, idCoreTenants),
          eq(coreUsersTenants.idCoreUsers, idCoreUsers),
        ),
      )
      .limit(1);
    return existing ?? null;
  }

  /** Keanggotaan AKTIF (tenant, user) wajib ada — fail 404 SYS-404. */
  async assertAnggotaAktif(
    exec: Db | Tx,
    idCoreTenants: number,
    idCoreUsers: number,
  ): Promise<UserTenantRow> {
    const [row] = await exec
      .select()
      .from(coreUsersTenants)
      .where(
        and(
          eq(coreUsersTenants.idCoreTenants, idCoreTenants),
          eq(coreUsersTenants.idCoreUsers, idCoreUsers),
          isNull(coreUsersTenants.dicabutPada),
        ),
      )
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `User id ${idCoreUsers} bukan anggota aktif tenant id ${idCoreTenants}.`,
        "SYS-404",
      );
    }
    return row;
  }

  /** Insert keanggotaan baru → baris lengkap (reaktivasi lewat updateTenantMemberById). */
  async insertTenantMember(exec: Db | Tx, nilai: TenantAnggotaBaru): Promise<UserTenantRow> {
    const [row] = await exec.insert(coreUsersTenants).values(nilai).returning();
    return row;
  }

  /**
   * Update keanggotaan by id — set dibangun pemanggil: reaktivasi
   * (dicabutPada null + isDefault payload), set default (isDefault true),
   * cabut (dicabutPada now + isDefault false; hasil returning diabaikan).
   */
  async updateTenantMemberById(
    exec: Db | Tx,
    id: number,
    set: TenantAnggotaUbahSet,
  ): Promise<UserTenantRow> {
    const [row] = await exec
      .update(coreUsersTenants)
      .set(set)
      .where(eq(coreUsersTenants.id, id))
      .returning();
    return row;
  }

  /** Jumlah anggota AKTIF lain (di luar satu user) — guard cabut anggota terakhir. */
  async countAnggotaAktifLain(
    exec: Db | Tx,
    idCoreTenants: number,
    idCoreUsers: number,
  ): Promise<number> {
    const [lainnya] = await exec
      .select({ count: sql<number>`count(*)::int` })
      .from(coreUsersTenants)
      .where(
        and(
          eq(coreUsersTenants.idCoreTenants, idCoreTenants),
          isNull(coreUsersTenants.dicabutPada),
          sql`${coreUsersTenants.idCoreUsers} <> ${idCoreUsers}`,
        ),
      );
    return lainnya?.count ?? 0;
  }

  /** Kosongkan default keanggotaan LAIN milik user (satu default per user). */
  async clearDefaultLain(exec: Db | Tx, idCoreUsers: number, keepId: number): Promise<void> {
    await exec
      .update(coreUsersTenants)
      .set({ isDefault: false })
      .where(
        and(
          eq(coreUsersTenants.idCoreUsers, idCoreUsers),
          eq(coreUsersTenants.isDefault, true),
          sql`${coreUsersTenants.id} <> ${keepId}`,
        ),
      );
  }

  /** Anggota aktif tenant (JOIN core_users) — default dulu, lalu alfabetis (switcher FE). */
  async listRowsAnggotaAktif(exec: Db | Tx, id: number): Promise<TenantMemberView[]> {
    const rows = await exec
      .select({
        idCoreUsers: coreUsersTenants.idCoreUsers,
        username: coreUsers.username,
        nama: coreUsers.name,
        isDefault: coreUsersTenants.isDefault,
        dicabutPada: coreUsersTenants.dicabutPada,
      })
      .from(coreUsersTenants)
      .innerJoin(coreUsers, eq(coreUsers.id, coreUsersTenants.idCoreUsers))
      .where(
        and(
          eq(coreUsersTenants.idCoreTenants, id),
          isNull(coreUsersTenants.dicabutPada),
        ),
      )
      .orderBy(desc(coreUsersTenants.isDefault), asc(coreUsers.username));
    return rows.map(memberToView);
  }

  /** Lengkapi baris keanggotaan dengan username+nama user (satu query). */
  async lengkapiAnggotaDenganUser(
    exec: Db | Tx,
    row: UserTenantRow,
  ): Promise<MemberRowWithUser> {
    const [user] = await exec
      .select({ username: coreUsers.username, nama: coreUsers.name })
      .from(coreUsers)
      .where(eq(coreUsers.id, row.idCoreUsers))
      .limit(1);
    return {
      ...row,
      username: user?.username ?? String(row.idCoreUsers),
      nama: user?.nama ?? String(row.idCoreUsers),
    };
  }

  /* ================================================================ */
  /* Guard user (core_users)                                           */
  /* ================================================================ */

  /** User wajib ada — fail 404 SYS-404 bila id tak dikenal. */
  async assertUserExists(exec: Db | Tx, id: number): Promise<void> {
    const [row] = await exec
      .select({ id: coreUsers.id })
      .from(coreUsers)
      .where(eq(coreUsers.id, id))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(`User id ${id} tidak ditemukan.`, "SYS-404");
    }
  }
}
