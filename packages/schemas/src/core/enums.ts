// Enum domain CORE — cermin 1:1 seluruh CREATE TYPE di ddl/01-core-v2.sql.

import { z } from "zod";

/** core_module_key — 12 modul ERP + system + payment-gateway + shipment +
 * ecommerce (ALTER TYPE DDL-side ddl/36; mirror disinkron patch 50) +
 * workflow engine (ALTER TYPE DDL-side ddl/75-wf-registry-modul.sql) +
 * AI LLM Provider (ALTER TYPE DDL-side ddl/87-ai.sql). */
export const moduleKeySchema = z.enum([
  "inventory",
  "accounting",
  "sales",
  "finance",
  "hr",
  "crm",
  "whatsapp-crm",
  "book",
  "pos",
  "purchasing",
  "asset",
  "ess",
  "fnb",
  "system",
  "payment-gateway",
  "shipment",
  "ecom",
  "wf",
  "ai-llm",
]);
export type ModuleKey = z.infer<typeof moduleKeySchema>;

/**
 * Kosakata registry aplikasi (nav & UI web) — SUPERSET `moduleKeySchema`:
 * kunci enum DB core_module_key + modul UI yang belum masuk enum DDL
 * (WA & klinik). Dipakai UI (filter, grid, dropdown modul);
 * nilai yang dikirim ke endpoint backend TETAP divalidasi `moduleKeySchema`.
 */
export const appModuleKeySchema = z.enum([
  ...moduleKeySchema.options,
  "wa",
  "regpas",
  "farmasi",
  "lab",
  "kasir",
  "rme",
  "penjamin",
  "jasmed",
  "kepatuhan",
  "dokter-portal",
]);
export type AppModuleKey = z.infer<typeof appModuleKeySchema>;

/** Daftar kunci modul registry aplikasi (iterasi UI — filter/grid/dropdown). */
export const APP_MODULE_KEYS: AppModuleKey[] = [...appModuleKeySchema.options];

/**
 * Kode permission v2 text-based `"{modul}.{fitur}.{method}"` — menggantikan
 * enum 8 aksi model v1 (`core_permission_code` dihapus dari DDL v2).
 * Contoh: "auth.refresh.post", "system.users.get", "inventory.stock.card.post".
 * Batas 96 karakter = varchar(96) core_permissions.code / core_routes.permission_code.
 */
export const permissionCodeSchema = z
  .string()
  .max(96, "Kode permission maksimal 96 karakter (varchar(96))")
  .regex(
    /^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/,
    'Format permission code: "{modul}.….{controller}.{action}" — segmen huruf kecil/angka/dash, kedalaman tidak dibatasi (mengikuti posisi controller); action = nama method handler',
  );
export type PermissionCode = z.infer<typeof permissionCodeSchema>;

/** core_permission_status — status entri katalog permission (v2). */
export const permissionStatusSchema = z.enum(["active", "disabled"]);
export type PermissionStatus = z.infer<typeof permissionStatusSchema>;

/** core_http_method — re-export dari routes.ts (sumber definisi route registry). */
export { httpMethodSchema, type HttpMethod } from "./routes";

/** core_audit_severity. */
export const auditSeveritySchema = z.enum(["info", "warning", "critical"]);
export type AuditSeverity = z.infer<typeof auditSeveritySchema>;

/** core_sod_enforcement. */

/** core_login_fail_reason. */
export const loginFailReasonSchema = z.enum([
  "unknown_user",
  "wrong_password",
  "locked",
  "inactive",
  "mfa_failed",
]);
export type LoginFailReason = z.infer<typeof loginFailReasonSchema>;

/** core_mfa_method — saat ini hanya totp. */
export const mfaMethodSchema = z.enum(["totp"]);
export type MfaMethod = z.infer<typeof mfaMethodSchema>;

/** core_outbox_status. */
export const outboxStatusSchema = z.enum(["pending", "delivered", "failed"]);
export type OutboxStatus = z.infer<typeof outboxStatusSchema>;

/** core_env_category. */
export const envCategorySchema = z.enum(["company", "smtp", "app", "storage"]);
export type EnvCategory = z.infer<typeof envCategorySchema>;

/** Tipe field konfigurasi environment (payload jsonb core_app_settings). */
export const envFieldTypeSchema = z.enum([
  "text",
  "textarea",
  "number",
  "email",
  "password",
  "select",
  "switch",
]);
export type EnvFieldType = z.infer<typeof envFieldTypeSchema>;
