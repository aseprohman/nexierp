// Audit CORE — jejak login (core_login_audit), audit trail pusat append-only & query-nya.

import { z } from "zod";
import { jsonObjectSchema } from "./common";
import {
  auditSeveritySchema,
  loginFailReasonSchema,
  moduleKeySchema,
} from "./enums";

/** View jejak percobaan login (core_login_audit — LoginAuditEntry). */
export const loginAuditEntrySchema = z.object({
  id: z.number().int().positive(),
  userId: z.number().int().positive().nullable(),
  usernameTried: z.string().min(1),
  success: z.boolean(),
  failReason: loginFailReasonSchema.nullable(),
  ipAddress: z.string().min(1),
  userAgent: z.string().min(1),
  attemptedAt: z.string().datetime({ offset: true }),
});
export type LoginAuditEntry = z.infer<typeof loginAuditEntrySchema>;

/** View audit trail pusat (core_audit_trail — AuditTrailEntry, append-only). */
export const auditTrailEntrySchema = z.object({
  id: z.number().int().positive(),
  at: z.string().datetime({ offset: true }),
  actorUserId: z.number().int().positive().nullable(),
  actorName: z.string().min(1),
  moduleKey: moduleKeySchema.nullable(),
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  action: z.string().min(1),
  beforeValue: jsonObjectSchema.nullable(),
  afterValue: jsonObjectSchema.nullable(),
  severity: auditSeveritySchema,
  ipAddress: z.string().min(1),
  userAgent: z.string().min(1),
  requestId: z.string().min(1),
});
export type AuditTrailEntry = z.infer<typeof auditTrailEntrySchema>;

/** Query audit trail — pagination + filter modul/aksi/severitas/teks/rentang tanggal. */
export const auditTrailQuerySchema = z.object({
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(200).default(20),
  moduleKey: moduleKeySchema.optional(),
  severity: auditSeveritySchema.optional(),
  action: z.string().min(1).optional(),
  /** Pencarian teks bebas: aktor, entitas, aksi, modul (paritas `query` mock api). */
  query: z.string().optional(),
  dateFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}/, "Gunakan tanggal ISO (YYYY-MM-DD)")
    .optional(),
  dateTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}/, "Gunakan tanggal ISO (YYYY-MM-DD)")
    .optional(),
});
export type AuditTrailQuery = z.infer<typeof auditTrailQuerySchema>;

/**
 * Filter audit trail TANPA pagination — query string GET /system/audit-trail
 * (page/limit ditangani PageRequest di lapisan controller).
 */
export const auditTrailFilterSchema = auditTrailQuerySchema.omit({
  page: true,
  limit: true,
});
export type AuditTrailFilter = z.infer<typeof auditTrailFilterSchema>;

/** Hasil ekspor audit trail (exportAuditTrail — ekspor sendiri tercatat di trail, R11). */
export const auditExportResultSchema = z.object({
  rows: z.number().int().min(0),
});
