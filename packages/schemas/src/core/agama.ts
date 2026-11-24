// Agama CORE — kosakata agama resmi (core_agama, ddl/72-core-agama.sql).
// Master kosakata domain lintas modul (biodata calon siswa PPDB &
// siswa AKD), pola master core_cluster: entity_id Tier A, `version`
// optimistic locking (PATCH wajib bawa version — 409 bila bentrok),
// soft delete — kunci bisnis `code` partial-unique hidup (reusable
// setelah hapus). FK masuk: ppdb_pendaftaran.id_core_agama &
// akd_siswa.id_core_agama (RESTRICT; NULL = data lama / kanal publik).
// Semua export berprefix `coreAgama` — aman di root barrel (konvensi
// anti-bentrok).

import { z } from "zod";
import { isoDateTimeSchema, versionSchema } from "./common";

/**
 * enum_status_aktif — kosakata lokal non-ekspor (instance pgEnum
 * `coreStatusAktif` di schema/core.ts). Nama polos `STATUS_AKTIF` milik inv
 * — guard G11: tidak di-re-ekspor agar tidak muncul dua kali di root barrel.
 */
const STATUS_AKTIF = ["AKTIF", "NONAKTIF"] as const;

/**
 * Kosakata code agama resmi — seed 7 baris (podman/seed-core-agama.sql).
 * FE pakai untuk konsistensi label/select; DB tetap varchar bebas dengan
 * ck btrim > 0 (master memakai kode generik, bukan enum Postgres).
 */
export const KOSAKATA_AGAMA = [
  "ISLAM",
  "KRISTEN_PROTESTAN",
  "KRISTEN_KATOLIK",
  "HINDU",
  "BUDDHA",
  "KHONGHUCU",
  "KEPERCAYAAN",
] as const;

/** Base agama (buat & dasar update) — code/nama wajib, urutan & status berdefault. */
export const coreAgamaBaseSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Kode agama wajib.")
    .max(50, "Kode agama maksimal 50 karakter."),
  nama: z
    .string()
    .trim()
    .min(1, "Nama agama wajib.")
    .max(100, "Nama agama maksimal 100 karakter."),
  urutan: z.number().int().min(0).default(0),
  status: z.enum(STATUS_AKTIF).default("AKTIF"),
});
export const coreAgamaCreateSchema = coreAgamaBaseSchema;
export type CoreAgamaCreate = z.infer<typeof coreAgamaCreateSchema>;

/** Update agama (PATCH) — parsial + `version` wajib (optimistic locking If-Match). */
export const coreAgamaUpdateSchema = coreAgamaBaseSchema.partial().extend({
  version: versionSchema,
});
export type CoreAgamaUpdate = z.infer<typeof coreAgamaUpdateSchema>;

/** View agama (list & pilihan dropdown) — tanpa agregat; ringkas. */
export const coreAgamaViewSchema = z.object({
  id: z.number(),
  entityId: z.string().uuid(),
  code: z.string(),
  nama: z.string(),
  urutan: z.number(),
  status: z.enum(STATUS_AKTIF),
  version: z.number(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type CoreAgamaView = z.infer<typeof coreAgamaViewSchema>;

/** Query daftar agama (GET list — pencarian code/nama + filter status). */
export const coreAgamaListQuerySchema = z.object({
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
export type CoreAgamaListQuery = z.infer<typeof coreAgamaListQuerySchema>;
