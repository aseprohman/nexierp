// Tenant CORE — registry tenant (core_tenants: kode lowercase unik, tier paket,
// status siklus hidup, kuota) + keanggotaan pengguna (core_users_tenants),
// set modul/fitur aktif (core_tenant_modules / core_tenant_features), settings
// jsonb per kategori (core_tenant_settings). Semua mutasi wajib membawa
// `version` (optimistic locking — header If-Match, 412 bila bentrok).

import { z } from "zod";
import { isoDateTimeSchema } from "./common";

/* ------------------------------------------------------------------ */
/* Enum — persis DDL core_tenants                                      */
/* ------------------------------------------------------------------ */

/** paket_tier core_tenants — tingkat paket langganan (dasar kuota default). */
export const PAKET_TIER = ["PS1", "PS2", "PS3"] as const;
export type PaketTier = (typeof PAKET_TIER)[number];

/** status core_tenants — siklus hidup tenant (provisi → aktif → ditangguhkan/ditutup). */
export const STATUS_TENANT = [
  "PROVISI",
  "AKTIF",
  "DITANGGUHKAN",
  "DITUTUP",
] as const;
export type StatusTenant = (typeof STATUS_TENANT)[number];

/* ------------------------------------------------------------------ */
/* CRUD tenant                                                         */
/* ------------------------------------------------------------------ */

/** Request provisio tenant baru (core_tenants) — kode lowercase unik via API. */
export const tenantCreateSchema = z.object({
  kode: z
    .string()
    .trim()
    .min(3, "Kode tenant minimal 3 karakter.")
    .max(50)
    .regex(
      /^[a-z0-9][a-z0-9._-]*$/,
      "Kode tenant hanya huruf kecil, angka, titik, garis — tanpa spasi.",
    ),
  nama: z.string().trim().min(2, "Nama tenant minimal 2 karakter.").max(100),
  paketTier: z.enum(PAKET_TIER).default("PS2"),
  /** Kuota pemakaian (null = tanpa batas eksplisit — ikut batas tier). */
  maxUsers: z.number().int().min(0).nullish(),
  maxLokasi: z.number().int().min(0).nullish(),
  kontakEmail: z.string().trim().email().max(150).nullish(),
  kontakTelepon: z.string().trim().max(50).nullish(),
});
export type TenantCreate = z.infer<typeof tenantCreateSchema>;

/** Update tenant — parsial tanpa default + `version` wajib (If-Match → 412). */
export const tenantUpdateSchema = tenantCreateSchema
  .partial()
  .omit({ paketTier: true })
  .extend({ paketTier: z.enum(PAKET_TIER).optional() })
  .extend({ version: z.number().int().min(1) });
export type TenantUpdate = z.infer<typeof tenantUpdateSchema>;

/** View tenant (core_tenants) — entityId = uuid entitas registry, waktu ISO 8601. */
export const tenantViewSchema = z.object({
  id: z.number().int().positive(),
  entityId: z.string().uuid(),
  kode: z.string().min(1),
  nama: z.string().min(1),
  paketTier: z.enum(PAKET_TIER),
  status: z.enum(STATUS_TENANT),
  maxUsers: z.number().int().min(0).nullable(),
  maxLokasi: z.number().int().min(0).nullable(),
  kontakEmail: z.string().nullable(),
  kontakTelepon: z.string().nullable(),
  /** Versi skema DB tenant (migrasi berjalan — default 1). */
  versiSkema: z.number().int(),
  version: z.number().int(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
  deletedAt: isoDateTimeSchema.nullable(),
});
export type TenantView = z.infer<typeof tenantViewSchema>;

/* ------------------------------------------------------------------ */
/* Keanggotaan, settings, modul/fitur, aksi siklus hidup               */
/* ------------------------------------------------------------------ */

/** Request tambah anggota tenant (core_users_tenants — pasangan user↔tenant). */
export const tenantMembersAddSchema = z.object({
  idCoreUsers: z.number().int().positive(),
  isDefault: z.boolean().default(false),
});
export type TenantMembersAdd = z.infer<typeof tenantMembersAddSchema>;

/** Request REPLACE settings satu kategori (core_tenant_settings) — semantik PUT role permissions. */
export const tenantSettingsSetSchema = z.object({
  kategori: z.string().trim().min(1).max(100),
  entri: z
    .array(
      z.object({
        kunci: z.string().trim().min(1).max(100),
        nilai: z.unknown(),
      }),
    )
    .min(1, "Minimal satu entri setting.")
    .max(100),
});
export type TenantSettingsSet = z.infer<typeof tenantSettingsSetSchema>;

/** Request REPLACE modul aktif tenant (core_tenant_modules) — id set pengganti seluruh baris. */
export const tenantModuleSetSchema = z.object({
  idModules: z.array(z.number().int().positive()).max(200),
});
export type TenantModuleSet = z.infer<typeof tenantModuleSetSchema>;

/** Request REPLACE fitur aktif tenant (core_tenant_features) — id set pengganti seluruh baris. */
export const tenantFeatureSetSchema = z.object({
  idFeatures: z.array(z.number().int().positive()).max(500),
});
export type TenantFeatureSet = z.infer<typeof tenantFeatureSetSchema>;

/** Aksi siklus hidup tenant (suspend/reactivate/close) — alasan opsional utk audit. */
export const tenantAksiSchema = z.object({
  alasan: z.string().trim().max(300).nullish(),
});
export type TenantAksi = z.infer<typeof tenantAksiSchema>;

/** View anggota tenant (core_users_tenants JOIN core_users) — dicabutPada non-null = akses dicabut. */
export const tenantMemberViewSchema = z.object({
  idCoreUsers: z.number().int().positive(),
  username: z.string().min(1),
  nama: z.string().min(1),
  isDefault: z.boolean(),
  dicabutPada: isoDateTimeSchema.nullable(),
});
export type TenantMemberView = z.infer<typeof tenantMemberViewSchema>;

/** View event tenant (riwayat aksi perubahan tenant — append-only utk audit). */
export const tenantEventViewSchema = z.object({
  id: z.number().int().positive(),
  aksi: z.string().min(1),
  payload: z.unknown(),
  aktor: z.string().nullable(),
  createdAt: isoDateTimeSchema,
});
export type TenantEventView = z.infer<typeof tenantEventViewSchema>;
