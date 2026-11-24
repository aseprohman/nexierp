// RBAC inti CORE v2.1 — permission string ter-compile, permission efektif,
// override per-user. Model SET-based (ddl/21): role menyandang SET permission
// (core_role_permissions), SET tersambung ke route (core_permissions_routes),
// satu sumber permission code = core_routes.permission_code; override
// per-user granularitasnya PER SET PERMISSION (core_user_permissions
// .id_core_permissions, ddl/52 — deny menang atas grant, hormati expires_at).

import { z } from "zod";
import { appModuleKeySchema } from "./enums";

/**
 * Permission string v2 `"{modul}.{fitur}.{method}"` — contoh nyata:
 * "auth.refresh.post", "system.users.get", "inventory.stock.card.post".
 * SATU SUMBER = kolom `core_routes.permission_code` (katalog core_permissions
 * TIDAK menyimpan code lagi sejak ddl/21).
 */
export const permissionStringSchema = z
  .string()
  .max(96)
  .regex(/^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/);

/** Permission efektif satu user — hasil UNION semua role (multi-role) + override per-user. */
export const effectivePermissionSchema = z.object({
  permissionCode: permissionStringSchema,
  granted: z.boolean(),
});
export type EffectivePermission = z.infer<typeof effectivePermissionSchema>;

/**
 * Request buat override permission per-user (core_user_permissions) —
 * granularitas PER SET PERMISSION: target = `permissionId` (id baris
 * core_permissions). `granted=false` = deny eksplisit (menang atas grant
 * role); `expiresAt` ISO 8601 — null/tidak dikirim = permanen.
 */
export const userOverrideBuatSchema = z.object({
  userId: z.number().int().min(1, "User wajib dipilih."),
  permissionId: z.number().int().min(1, "Permission wajib dipilih."),
  granted: z.boolean(),
  expiresAt: z.string().datetime({ offset: true }).nullish(), // ISO 8601; null/absen = permanen
});
export type UserOverrideBuat = z.infer<typeof userOverrideBuatSchema>;

/** View override per-user PER SET — satu baris core_user_permissions hidup. */
export const userOverrideViewSchema = z.object({
  id: z.number().int(),
  userId: z.number().int(),
  userName: z.string(),
  permissionId: z.number().int(),
  permissionName: z.string(),
  /** Prefix nama permission sebelum titik pertama ("acc.jurnal.post" → "acc"). */
  moduleKey: z.string(),
  granted: z.boolean(),
  grantedByName: z.string().nullable(),
  grantedAt: z.string(),
  /** Null = override permanen (tanpa kedaluwarsa). */
  expiresAt: z.string().nullable(),
});
export type UserOverrideView = z.infer<typeof userOverrideViewSchema>;

/**
 * Baris grid izin efektif UI (halaman Pengguna & editor izin) — proyeksi
 * `effectivePermissions` (string[]) dari userDetailSchema ke grid
 * `{modul} × {aksi}` di sisi web. `source` dijamin lapisan api web hanya
 * `role_global` (ter-grant via role) atau `deny` (tidak ter-grant).
 */
export const effectiveGridRowSchema = z.object({
  moduleKey: appModuleKeySchema,
  permissionCode: z.string().min(1),
  granted: z.boolean(),
  source: z.enum(["role_global", "deny"]),
});
export type EffectiveGridRow = z.infer<typeof effectiveGridRowSchema>;

/** Label tampilan sumber izin efektif di grid UI (kolom tooltip users-page). */
export const EFFECTIVE_SOURCE_LABEL: Record<
  EffectiveGridRow["source"],
  string
> = {
  role_global: "Global role",
  deny: "Default deny",
};

/** Kolom grid izin efektif UI — warisan 8 aksi (R11); kolom users-page & mock seed. */
export const PERMISSION_ORDER = [
  "view",
  "create",
  "edit",
  "delete",
  "approve",
  "post",
  "void",
  "export",
] as const;
export type PermissionAction = (typeof PERMISSION_ORDER)[number];
