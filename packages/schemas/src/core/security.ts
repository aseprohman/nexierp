// Keamanan CORE — parameter keamanan (core_meta "security"), riwayat password, IP allowlist, MFA.

import { z } from "zod";
import { isoDateTimeSchema } from "./common";
import { mfaMethodSchema } from "./enums";

/** Parameter keamanan autentikasi — nilai jsonb core_meta.id="security" (camelCase). */
export const securitySettingsSchema = z.object({
  maxFailedAttempts: z.number().int().min(1).max(100),
  lockoutMinutes: z.number().int().min(1).max(1440),
  sessionTtlHours: z.number().int().min(1).max(720),
});
export type SecuritySettings = z.infer<typeof securitySettingsSchema>;

/** Default seed — DEFAULT_SECURITY_SETTINGS di types.ts. */
export const defaultSecuritySettings: SecuritySettings = {
  maxFailedAttempts: 5,
  lockoutMinutes: 60,
  sessionTtlHours: 12,
};

/** View riwayat password (core_password_history — hash dimasker di mockup). */
export const passwordHistoryEntrySchema = z.object({
  id: z.number().int().positive(),
  userId: z.number().int().positive(),
  userName: z.string().min(1),
  setAt: isoDateTimeSchema,
  maskedHash: z.string().min(1),
});
export type PasswordHistoryEntry = z.infer<typeof passwordHistoryEntrySchema>;

/** View aturan allowlist IP (core_ip_allowlist — target berelasi role/user). */
export const ipAllowlistRuleSchema = z.object({
  id: z.number().int().positive(),
  roleCode: z.string().nullable(),
  userId: z.number().int().positive().nullable(),
  target: z.string().min(1),
  cidr: z.string().min(1),
  note: z.string().nullable(),
  createdAt: isoDateTimeSchema,
});
export type IpAllowlistRule = z.infer<typeof ipAllowlistRuleSchema>;

/** Request tambah aturan allowlist — minimal satu target (CHECK target_required di DDL). */
export const createIpAllowlistRuleSchema = z
  .object({
    roleCode: z.string().min(1).nullable().optional(),
    userId: z.number().int().positive().nullable().optional(),
    cidr: z
      .string()
      .regex(
        /^\d{1,3}(\.\d{1,3}){3}(\/(3[0-2]|[12]?\d))?$/,
        "Format CIDR IPv4, mis. 10.10.4.0/24",
      ),
    note: z.string().max(200).nullable().optional(),
  })
  .refine((v) => v.roleCode != null || v.userId != null, {
    message: "Aturan allowlist wajib menyasar role atau user",
  });
export type CreateIpAllowlistRuleInput = z.infer<
  typeof createIpAllowlistRuleSchema
>;

/** View MFA 1:1 user (core_user_mfa — UserMfa). */
export const mfaSchema = z.object({
  userId: z.number().int().positive(),
  userName: z.string().min(1),
  method: mfaMethodSchema,
  confirmedAt: isoDateTimeSchema.nullable(),
  enabled: z.boolean(),
  lastUsedAt: isoDateTimeSchema.nullable(),
  recoveryCodesLeft: z.number().int().min(0),
});
export type UserMfa = z.infer<typeof mfaSchema>;

/**
 * Baris tabel status MFA per pengguna — LEFT JOIN core_users ×
 * core_user_mfa (paging server halaman Security): pengguna TANPA baris MFA
 * tetap tampil (`mfa: null` = "belum daftar"), bukan hilang dari halaman.
 */
export const userMfaStatusSchema = z.object({
  userId: z.number().int().positive(),
  userName: z.string().min(1),
  username: z.string().min(1),
  mfa: mfaSchema.nullable(),
});
export type UserMfaStatus = z.infer<typeof userMfaStatusSchema>;

/** Request aktif/nonaktifkan MFA user (setMfaEnabled). */
export const setMfaSchema = z.object({
  userId: z.number().int().positive(),
  enabled: z.boolean(),
});
