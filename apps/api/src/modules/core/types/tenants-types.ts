// types/tenants-types — tipe & override lokal fitur tenants modul core (dipindah verbatim dari system-tenants.controller.ts + system-tenants.service.ts; file sumber dibersihkan pada gelombang konsolidasi).
import { z } from "zod";

import { PAKET_TIER, STATUS_TENANT, type StatusTenant } from "@nexierp/schemas";

/** Query daftar tenant — paging + filter search/status/tier. */
const tenantListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(20),
  search: z.string().trim().max(120).optional(),
  status: z.enum(STATUS_TENANT).optional(),
  tier: z.enum(PAKET_TIER).optional(),
});

/** Query settings — filter satu kategori (opsional). */
const tenantSettingsQuerySchema = z.object({
  kategori: z.string().trim().min(1).max(100).optional(),
});

/**
 * Body PUT /:id/tier — `{ paketTier }` wajib; `version` opsional di body
 * (dipakai bila header If-Match tidak dikirim).
 */
const tenantTierSetSchema = z.object({
  paketTier: z.enum(PAKET_TIER),
  version: z.number().int().min(1).optional(),
});

/** Baris katalog modul tenant (GET/PUT modules). */
const tenantModuleRowSchema = z.object({
  id: z.number().int().positive(),
  key: z.string().min(1),
  nama: z.string(),
  aktif: z.boolean(),
});

/** Baris katalog fitur tenant (GET/PUT features). */
const tenantFeatureRowSchema = z.object({
  id: z.number().int().positive(),
  moduleKey: z.string().min(1),
  key: z.string().min(1),
  nama: z.string(),
  aktif: z.boolean(),
});

/** Baris setting tenant (GET/PUT settings). */
const tenantSettingRowSchema = z.object({
  kategori: z.string().min(1),
  kunci: z.string().min(1),
  nilai: z.unknown(),
});

/** Envelope `{ rows, total }` — daftar paging tenant & anggota. */
const tenantListEnvelope = <T extends z.ZodTypeAny>(item: T) =>
  z.object({ rows: z.array(item), total: z.number().int().min(0) });

/** Aksi siklus hidup yang sah (suspend/reactivate/close). */
export type TenantLifecycleAction = "suspend" | "reactivate" | "close";

/* ------------------------------------------------------------------ */
/* Konstanta siklus hidup tenant (aturan bentuk 9 — pindahan service)  */
/* ------------------------------------------------------------------ */

/** Transisi status sah: dari → ke (sisanya 409). */
export const TRANSISI_STATUS: Record<TenantLifecycleAction, Partial<Record<StatusTenant, StatusTenant>>> = {
  // PROVISI TIDAK bisa langsung suspend/close — wajib reaktivasi dulu.
  suspend: { AKTIF: "DITANGGUHKAN" },
  reactivate: { PROVISI: "AKTIF", DITANGGUHKAN: "AKTIF" },
  close: { AKTIF: "DITUTUP", DITANGGUHKAN: "DITUTUP" },
};

/** Nama event core_tenant_events per aksi siklus hidup. */
export const AKSI_EVENT: Record<TenantLifecycleAction, string> = {
  suspend: "SUSPEND",
  reactivate: "REAKTIVASI",
  close: "TUTUP",
};

export {
  tenantListQuerySchema,
  tenantSettingsQuerySchema,
  tenantTierSetSchema,
  tenantModuleRowSchema,
  tenantFeatureRowSchema,
  tenantSettingRowSchema,
  tenantListEnvelope,
};
