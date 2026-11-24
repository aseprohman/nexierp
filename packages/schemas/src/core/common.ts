// Primitif bersama domain CORE — pagination, envelope API, konvensi datetime ISO.

import { z } from "zod";

/** Tanggal-waktu ISO 8601 (kolom timestamptz; seed memakai `new Date().toISOString()`). */
export const isoDateTimeSchema = z.string().datetime({ offset: true });

/** Optimistic lock (If-Match) — kolom `version` header transaksional/master (patch per modul). */
export const versionSchema = z.number().int().min(0);

/** Nilai jsonb generik (object bebas — before/after audit, payload outbox, meta). */
export const jsonValueSchema: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

/** Record jsonb berbentuk object (before_value/after_value core_audit_trail). */
export const jsonObjectSchema = z.record(z.string(), z.unknown());

/** Permintaan halaman — sort `field` ASC atau `-field` DESC; filter bebas key=value. */
export const pageRequestSchema = z.object({
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(200).default(20),
  sort: z
    .string()
    .regex(/^-?\w+$/, "Gunakan `field` (ASC) atau `-field` (DESC)")
    .optional(),
  filter: z.record(z.string(), z.string()).optional(),
});
export type PageRequest = z.infer<typeof pageRequestSchema>;

/** Metadata halaman jawaban (dihitung backend). */
export const pageMetaSchema = z.object({
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});
export type PageMeta = z.infer<typeof pageMetaSchema>;

/** Halaman generik (TS manual — bukan zod, item bertipe hasil z.infer view). */
export interface Page<T> {
  items: T[];
  meta: PageMeta;
}

/** Error API standar. */
export const apiErrorSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  details: z.unknown().optional(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

/** Helper envelope respons: bungkus schema data menjadi { success, data?, error? }. */
export function apiEnvelope<T extends z.ZodTypeAny>(data: T) {
  return z.object({
    success: z.boolean(),
    data: data.optional(),
    error: apiErrorSchema.optional(),
  });
}

/** Bentuk envelope pada level tipe (untuk konsumsi frontend tanpa zod). */
export type ApiEnvelope<T> =
  { success: true; data: T } | { success: false; error: ApiError };

/** Respons mutasi tanpa payload — `data: { ok: true }` (konvensi controller system). */
export const okDataSchema = z.object({ ok: z.literal(true) });

/** Param path `:id` numerik — coerce string → int positif (util controller). */
export const numericIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});
