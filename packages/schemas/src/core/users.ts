// Pengguna CORE — request CRUD user, reset password, view berelasi (UserRow / UserDetail).

import { z } from "zod";
import { isoDateTimeSchema } from "./common";
import { userOverrideViewSchema } from "./rbac";
import { sessionRowSchema } from "./sessions";
import { mfaSchema } from "./security";

/** Request buat user — MULTI-ROLE via array id role (junction core_users_roles), password dibuat backend. */
export const createUserSchema = z.object({
  username: z
    .string()
    .min(3)
    .max(64)
    .regex(
      /^[a-z0-9_.-]+$/,
      "Username: huruf kecil, angka, titik, underscore, dash",
    ),
  email: z.string().email().optional(),
  fullName: z.string().min(1, "Nama lengkap wajib diisi"),
  department: z.string().min(1, "Departemen wajib diisi"),
  /** Role yang dipegang (urutan tidak menentukan hierarki — semua role setara). */
  roleIds: z.array(z.number().int().positive()).min(1, "Minimal satu role"),
  isActive: z.boolean().default(true),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

/** Request update user — semua field opsional kecuali id. */
export const updateUserSchema = z
  .object({ id: z.number().int().positive() })
  .merge(
    createUserSchema
      .partial()
      .omit({ isActive: true })
      .extend({ isActive: z.boolean().optional() }),
  );
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

/** Request reset password — bila `temporaryPassword` kosong, backend yang men-generate. */
export const resetPasswordSchema = z.object({
  userId: z.number().int().positive(),
  temporaryPassword: z.string().min(8).optional(),
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/** Request aktif/nonaktifkan user (deaktivasi mencabut semua sesi aktif). */
export const setUserActiveSchema = z.object({
  userId: z.number().int().positive(),
  isActive: z.boolean(),
});

/** Request buka kunci user (reset failed_login_attempts & locked_until). */
export const unlockUserSchema = z.object({
  userId: z.number().int().positive(),
});

/* Body endpoint path-style (id di path, bukan body):
   PATCH /system/users/:id/active, PUT /system/users/:id/roles,
   POST /system/users/:id/password-reset. */

/** Body PATCH /system/users/:id/active. */
export const setUserActiveBodySchema = z.object({
  isActive: z.boolean(),
});

/** Body PUT /system/users/:id/roles — REPLACE semua role user (id numerik, minimal satu). */
export const assignUserRolesSchema = z.object({
  roleIds: z.array(z.number().int().positive()).min(1, "Minimal satu role"),
});
export type AssignUserRolesInput = z.infer<typeof assignUserRolesSchema>;

/** Body POST /system/users/:id/password-reset — kosong = backend men-generate. */
export const resetPasswordBodySchema = z.object({
  temporaryPassword: z.string().min(8).optional(),
});

/** Respons POST /system/users/:id/password-reset — password sementara tampil SEKALI. */
export const passwordResetResultSchema = z.object({
  temporaryPassword: z.string().min(8),
});
export type PasswordResetResult = z.infer<typeof passwordResetResultSchema>;

/** View user TANPA password_hash — MULTI-ROLE: semua role {code, role} hasil JOIN core_roles. */
export const userViewSchema = z.object({
  id: z.number().int().positive(),
  username: z.string().min(1),
  name: z.string().min(1),
  email: z.string(),
  /** Semua role dipegang user (junction core_users_roles). */
  roles: z.array(
    z.object({ code: z.string().min(1), role: z.string().min(1) }),
  ),
  department: z.string(),
  isActive: z.boolean(),
  passwordChangedAt: isoDateTimeSchema.nullable(),
  mustChangePassword: z.boolean(),
  failedLoginAttempts: z.number().int().min(0),
  lockedUntil: isoDateTimeSchema.nullable(),
  mfaEnabled: z.boolean(),
  lastLoginAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type UserView = z.infer<typeof userViewSchema>;

/** View penugasan role (core_users_roles — UserRoleAssignment). */
export const userRoleAssignmentSchema = z.object({
  userId: z.number().int().positive(),
  roleCode: z.string().min(1),
  assignedBy: z.string().min(1),
  assignedAt: isoDateTimeSchema,
});
export type UserRoleAssignment = z.infer<typeof userRoleAssignmentSchema>;

/** Request penugasan role tambahan ke user. */
export const assignUserRoleSchema = z.object({
  userId: z.number().int().positive(),
  roleCode: z.string().min(1),
});

/** View override per-user (UserPermissionOverride — model v2). */
export const userPermissionOverrideViewSchema = userOverrideViewSchema;
export type UserPermissionOverride = z.infer<typeof userPermissionOverrideViewSchema>;

/** Detail lengkap satu user untuk Sheet Pengguna (UserDetail di types.ts). */
export const userDetailSchema = z.object({
  user: userViewSchema,
  extraRoles: z.array(userRoleAssignmentSchema),
  /** Permission code efektif hasil resolveEffective (union role + override, string saja). */
  effectivePermissions: z.array(z.string()),
  /** Izin dari Role — nama SET yang dipegang user via junction role (ddl/44-era RBAC v2). */
  rolePermissions: z.array(z.string()),
  overrides: z.array(userPermissionOverrideViewSchema),
  sessions: z.array(sessionRowSchema),
  mfa: mfaSchema.nullable(),
});
export type UserDetail = z.infer<typeof userDetailSchema>;

/** Statistik halaman Overview modul System (read model fetchOverviewStats). */
export const systemOverviewStatsSchema = z.object({
  totalUsers: z.number().int().min(0),
  activeUsers: z.number().int().min(0),
  lockedUsers: z.number().int().min(0),
  mfaUsers: z.number().int().min(0),
  activeSessions: z.number().int().min(0),
  failedLogins24h: z.number().int().min(0),
  roles: z.number().int().min(0),
  auditToday: z.number().int().min(0),
});
export type SystemOverviewStats = z.infer<typeof systemOverviewStatsSchema>;

/** Statistik overview + hitungan registry (GET /system/overview — field ekstra v2). */
export const overviewStatsV2Schema = systemOverviewStatsSchema.extend({
  routes: z.number().int().min(0),
  permissions: z.number().int().min(0),
});
export type OverviewStatsV2 = z.infer<typeof overviewStatsV2Schema>;
