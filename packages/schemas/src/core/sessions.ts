// Sesi CORE — baris sesi server-side per perangkat (core_sessions) & pencabutan.

import { z } from "zod";
import { isoDateTimeSchema } from "./common";

/**
 * View sesi (core_sessions — UserSession). Identitas waktu = `loginAt`
 * (kolom DDL `login_at`; tidak ada kolom created_at di core_sessions).
 */
export const sessionRowSchema = z.object({
  id: z.number().int().positive(),
  userId: z.number().int().positive(),
  userName: z.string().min(1),
  deviceKey: z.string().nullable(),
  loginAt: isoDateTimeSchema,
  expiresAt: isoDateTimeSchema,
  logoutAt: isoDateTimeSchema.nullable(),
  revokedAt: isoDateTimeSchema.nullable(),
  ipAddress: z.string().min(1),
  userAgent: z.string().min(1),
  device: z.string().min(1),
  isValid: z.boolean(),
});
export type SessionRow = z.infer<typeof sessionRowSchema>;

/** Request cabut sesi (revokeSession — set revoked_at & is_valid=false). */
export const revokeSessionSchema = z.object({
  sessionId: z.number().int().positive(),
});
