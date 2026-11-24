// Cluster CORE — klasifikasi modul per cluster aplikasi (core_cluster,
// ddl/55-core-cluster.sql: "SEKOLAH ISLAM TERPADU", "UMKM FOOD", …) +
// assignment N:M ke modul registry (core_cluster_modules) + detail
// cluster-modul ↔ fitur (core_cluster_features). Master pola
// core_metode_bayar/core_tenants: entity_id Tier A, `version` optimistic
// locking (PATCH wajib bawa version — 412 bila bentrok), soft delete —
// kunci bisnis `code` partial-unique hidup (reusable setelah hapus).
// Junction: unassign = soft delete, re-assign boleh (pair partial-unique
// hidup). Semua export berprefix `coreCluster` — aman di root barrel
// (konvensi anti-bentrok).

import { z } from "zod";
import { isoDateTimeSchema, versionSchema } from "./common";
import { moduleKeySchema } from "./enums";

/**
 * enum_status_aktif — kosakata lokal non-ekspor (instance pgEnum
 * `coreStatusAktif` di schema/core.ts). Nama polos `STATUS_AKTIF` milik inv
 * — guard G11: tidak di-re-ekspor agar tidak muncul dua kali di root barrel.
 */
const STATUS_AKTIF = ["AKTIF", "NONAKTIF"] as const;

/** Base cluster (buat & dasar update) — code/nama wajib, urutan & status berdefault. */
export const coreClusterBaseSchema = z.object({
  code: z.string().trim().min(1, "Kode cluster wajib.").max(50, "Kode cluster maksimal 50 karakter."),
  nama: z.string().trim().min(1, "Nama cluster wajib.").max(100, "Nama cluster maksimal 100 karakter."),
  deskripsi: z.string().trim().max(200).nullish(),
  icon: z.string().trim().max(50).nullish(),
  tone: z.string().trim().max(100).nullish(),
  urutan: z.number().int().min(0).default(0),
  status: z.enum(STATUS_AKTIF).default("AKTIF"),
});
export const coreClusterCreateSchema = coreClusterBaseSchema;
export type CoreClusterCreate = z.infer<typeof coreClusterCreateSchema>;

/** Update cluster (PATCH) — parsial + `version` wajib (optimistic locking If-Match). */
export const coreClusterUpdateSchema = coreClusterBaseSchema.partial().extend({
  version: versionSchema,
});
export type CoreClusterUpdate = z.infer<typeof coreClusterUpdateSchema>;

/** View cluster (list & dasar detail) — `jumlahModul` = count assignment hidup. */
export const coreClusterViewSchema = z.object({
  id: z.number(),
  entityId: z.string().uuid(),
  code: z.string(),
  nama: z.string(),
  deskripsi: z.string().nullish(),
  icon: z.string().nullish(),
  tone: z.string().nullish(),
  urutan: z.number(),
  status: z.enum(STATUS_AKTIF),
  version: z.number(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
  /** Jumlah assignment modul hidup (deleted_at IS NULL) — dihitung backend. */
  jumlahModul: z.number().int().min(0),
});
export type CoreClusterView = z.infer<typeof coreClusterViewSchema>;

/** Item modul dalam detail cluster — 1 baris core_cluster_modules hidup. */
export const coreClusterModulViewSchema = z.object({
  /** id baris core_cluster_modules. */
  id: z.number(),
  idCoreModules: z.number(),
  key: moduleKeySchema,
  name: z.string(),
  tagline: z.string(),
  enabled: z.boolean(),
  fiturIds: z.array(z.number().int()),
});
export type CoreClusterModulView = z.infer<typeof coreClusterModulViewSchema>;

/** Detail cluster = view + daftar modul ter-assign (beserta fiturnya). */
export const coreClusterDetailSchema = coreClusterViewSchema.extend({
  modul: z.array(coreClusterModulViewSchema),
});
export type CoreClusterDetail = z.infer<typeof coreClusterDetailSchema>;

/** Opsi modul untuk UI assign — katalog modul + status + katalog fitur per modul. */
export const coreClusterModulOptionSchema = z.object({
  id: z.number(),
  key: moduleKeySchema,
  name: z.string(),
  tagline: z.string(),
  enabled: z.boolean(),
  fitur: z.array(
    z.object({
      id: z.number(),
      featuresFolder: z.string(),
      description: z.unknown().nullish(),
    }),
  ),
});
export type CoreClusterModulOption = z.infer<typeof coreClusterModulOptionSchema>;

/** Sinkronisasi modul cluster — set penuh id core_modules (replace assignment hidup). */
export const coreClusterModulSyncSchema = z.object({
  modulIds: z.array(z.number().int().min(1)),
});
export type CoreClusterModulSync = z.infer<typeof coreClusterModulSyncSchema>;

/** Sinkronisasi fitur satu cluster-modul — set penuh id core_modules_features. */
export const coreClusterFiturSyncSchema = z.object({
  fiturIds: z.array(z.number().int().min(1)),
});
export type CoreClusterFiturSync = z.infer<typeof coreClusterFiturSyncSchema>;

// ---------------------------------------------------------------------------
// Query list (server-side: page/limit/sort/search/filter — STD-04; bentuk
// mengikuti filesListQuerySchema core — coerce string query HTTP).
// ---------------------------------------------------------------------------

/** Query daftar cluster (GET list — pencarian code/nama + filter status). */
export const coreClusterListQuerySchema = z.object({
  /** Pencarian code/nama (ILIKE). */
  search: z.string().max(120).optional(),
  /** Filter status hidup. */
  status: z.enum(STATUS_AKTIF).optional(),
  /** Urutan: `field` ASC atau `-field` DESC (konvensi pageRequestSchema). */
  sort: z
    .string()
    .regex(/^-?\w+$/, "Gunakan `field` (ASC) atau `-field` (DESC)")
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type CoreClusterListQuery = z.infer<typeof coreClusterListQuerySchema>;
