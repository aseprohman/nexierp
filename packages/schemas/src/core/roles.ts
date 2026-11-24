// Role CORE v2 — role sebagai data (core_roles: code, role), multi-role per
// user via core_users_roles. Batas tier fitur TIDAK lagi milik role
// (max_app_mode dihapus — tier paket akan diatur di tabel tenant).

import { z } from "zod";
import { isoDateTimeSchema } from "./common";

/** Request buat role baru (core_roles) — `role` = label tampilan (kolom DDL `role`). */
export const createRoleSchema = z.object({
  code: z
    .string()
    .min(2)
    .max(32)
    .regex(/^[a-z0-9_-]+$/, "Kode role: huruf kecil, angka, dash/underscore"),
  role: z.string().min(1, "Nama role wajib diisi"),
  description: z.string().max(500).optional(),
});
export type CreateRoleInput = z.infer<typeof createRoleSchema>;

/** Update role berdasarkan id — role system tak boleh diubah kodenya (dicegah backend). */
export const updateRoleSchema = z.object({
  id: z.number().int().positive(),
  role: z.string().min(1).optional(),
  description: z.string().max(500).nullable().optional(),
});

/** View role + jumlah member opsional (JOIN core_users_roles). */
export const roleViewSchema = z.object({
  id: z.number().int().positive(),
  code: z.string().min(1),
  role: z.string().min(1),
  description: z.string().nullable(),
  isSystem: z.boolean(),
  memberCount: z.number().int().min(0).optional(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type RoleView = z.infer<typeof roleViewSchema>;

/** Request REPLACE grant permission role — id SET (core_permissions) pengganti seluruh grant. */
export const replaceRolePermissionsSchema = z.object({
  permissionIds: z.array(z.number().int().positive()),
});
export type ReplaceRolePermissionsInput = z.infer<
  typeof replaceRolePermissionsSchema
>;
