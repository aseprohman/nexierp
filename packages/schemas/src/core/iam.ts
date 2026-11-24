// IAM CORE (v2.1 SET-based) — katalog SET permission, junction SET↔route, menu tree
// per-role, fitur per-modul (core_permissions, core_permissions_routes,
// core_menus, core_roles_menus, core_modules_features).

import { z } from "zod";
import { isoDateTimeSchema } from "./common";
import { moduleKeySchema, permissionStatusSchema } from "./enums";

/**
 * View satu SET permission (core_permissions — TANPA kolom code sejak
 * ddl/21; satu sumber permission code = core_routes.permission_code).
 * `routeCount` = jumlah route tersambung via junction core_permissions_routes.
 */
export const permissionViewSchema = z.object({
  id: z.number().int().positive(),
  /** Nama SET permission (mis. "system.users") — unik per modul. */
  name: z.string().min(1).max(150),
  description: z.string().nullable(),
  /** Modul pemilik SET (FK core_modules) — null = platform/lintas modul. */
  moduleKey: moduleKeySchema.nullable(),
  status: permissionStatusSchema,
  isSystem: z.boolean(),
  /** Jumlah route pada SET (junction core_permissions_routes). */
  routeCount: z.number().int().min(0),
  createdAt: isoDateTimeSchema,
});
export type PermissionView = z.infer<typeof permissionViewSchema>;

/**
 * Request sambungkan SET permission ke sekumpulan route
 * (core_permissions_routes). Semantik REPLACE: `routeIds` menggantikan set
 * route milik SET (array kosong = lepas semua). SET diidentifikasi dari
 * path (`:id`) — tidak ada lagi permission code di body (code hanya ada di
 * core_routes).
 */
export const assignRoutesSchema = z.object({
  routeIds: z.array(z.number().int().positive()),
});
export type AssignRoutesInput = z.infer<typeof assignRoutesSchema>;

/** Baris menu (core_menus — data-driven nav; urlPath null = grup, externalHref = link eksternal). */
export const menuSchema = z.object({
  id: z.number().int().positive(),
  text: z.string().min(1).max(100),
  urlPath: z.string().max(255).nullable(),
  order: z.number().int().nullable(),
  /** Parent pada tree (self-FK core_menus.parent) — null = root. */
  parent: z.number().int().positive().nullable(),
  icon: z.string().max(50).nullable(),
  externalHref: z.string().max(255).nullable(),
  /** Modul pemilik menu (FK core_modules) — null = header global/tanpa modul. */
  idCoreModules: z.number().int().positive().nullable(),
});
export type Menu = z.infer<typeof menuSchema>;

/** Bentuk bertipe node menu tree (untuk rekursi z.lazy — pola jsonValueSchema). */
export interface MenuTreeNode {
  id: number;
  text: string;
  urlPath: string | null;
  order: number | null;
  icon: string | null;
  externalHref: string | null;
  idCoreModules: number | null;
  children: MenuTreeNode[];
}

/** Node menu tree hasil penyusunan parent→children (read model nav per role). */
export const menuTreeNodeSchema: z.ZodType<MenuTreeNode> = z.lazy(() =>
  z.object({
    id: z.number().int().positive(),
    text: z.string().min(1),
    urlPath: z.string().nullable(),
    order: z.number().int().nullable(),
    icon: z.string().nullable(),
    externalHref: z.string().nullable(),
    idCoreModules: z.number().int().positive().nullable(),
    children: z.array(menuTreeNodeSchema),
  }),
);

/** Request set menu yang dipegang satu role (core_roles_menus — semantik REPLACE). */
export const assignMenusSchema = z.object({
  roleId: z.number().int().positive(),
  menuIds: z.array(z.number().int().positive()),
});
export type AssignMenusInput = z.infer<typeof assignMenusSchema>;

/** View satu penugasan menu ke role (baris junction core_roles_menus). */
export const roleMenuAssignSchema = z.object({
  id: z.number().int().positive(),
  roleId: z.number().int().positive(),
  menuId: z.number().int().positive(),
  createdAt: isoDateTimeSchema,
});
export type RoleMenuAssign = z.infer<typeof roleMenuAssignSchema>;

/** View fitur per modul (core_modules_features — folder fitur + siklus aktif). */
export const moduleFeatureViewSchema = z.object({
  id: z.number().int().positive(),
  moduleKey: moduleKeySchema,
  /** Identitas fitur — folder/slug nav (varchar(50), unik per modul). */
  featuresFolder: z.string().min(1).max(50),
  isActive: z.boolean(),
  isSystem: z.boolean(),
});
export type ModuleFeatureView = z.infer<typeof moduleFeatureViewSchema>;

/* ================================================================== */
/* Schema mutasi IAM & registry modul — dipakai controller system      */
/* ================================================================== */

/** Body POST menu — text wajib; urlPath null = grup; externalHref = link eksternal. */
export const createMenuSchema = z.object({
  text: z.string().min(1).max(100),
  urlPath: z.string().max(255).nullable().optional(),
  parent: z.number().int().positive().nullable().optional(),
  order: z.number().int().nullable().optional(),
  cssClass: z.string().max(30).nullable().optional(),
  icon: z.string().max(50).nullable().optional(),
  externalHref: z.string().max(255).nullable().optional(),
  /** Modul pemilik menu (FK core_modules) — null = header global. */
  idCoreModules: z.number().int().positive().nullable().optional(),
});
export type CreateMenuInput = z.infer<typeof createMenuSchema>;

/** Body PATCH menu — semua opsional. */
export const updateMenuSchema = createMenuSchema.partial();
export type UpdateMenuInput = z.infer<typeof updateMenuSchema>;

/** Body POST permission — nama SET wajib; identitas unik = (name, modul). */
export const createPermissionSchema = z.object({
  name: z.string().min(1).max(150),
  description: z.string().optional(),
  moduleKey: z.string().optional(),
  featuresFolder: z.string().optional(),
});
export type CreatePermissionInput = z.infer<typeof createPermissionSchema>;

/** Body PATCH permission — semua opsional; null = bersihkan (name/description/module/feature). */
export const updatePermissionSchema = z.object({
  name: z.string().min(1).max(150).nullable().optional(),
  description: z.string().nullable().optional(),
  status: permissionStatusSchema.optional(),
  moduleKey: z.string().nullable().optional(),
  featuresFolder: z.string().nullable().optional(),
});
export type UpdatePermissionInput = z.infer<typeof updatePermissionSchema>;

/** Body PATCH /system/features/:id — aktif/nonaktifkan fitur modul. */
export const setFeatureActiveBodySchema = z.object({
  isActive: z.boolean(),
});

/** View registry modul (GET /system/modules — listModules; ModuleRegistry UI web). */
export const moduleRegistryViewSchema = z.object({
  /** PK numerik core_modules — dipakai menu-builder untuk set `id_core_modules`. */
  id: z.number().int().positive(),
  key: z.string().min(1),
  name: z.string().min(1),
  tagline: z.string().min(1),
  tone: z.string().min(1),
  isCore: z.boolean(),
  enabled: z.boolean(),
  enabledAt: isoDateTimeSchema,
  disabledAt: isoDateTimeSchema.nullable(),
  disabledBy: z.string().nullable(),
});
export type ModuleRegistryView = z.infer<typeof moduleRegistryViewSchema>;

/** Hasil enable/disable modul (POST /system/modules/:key/enable|disable). */
export const moduleEnabledResultSchema = z.object({
  changed: z.boolean(),
  key: z.string().min(1),
  enabled: z.boolean(),
});
export type ModuleEnabledResult = z.infer<typeof moduleEnabledResultSchema>;

/* ================================================================== */
/* Data scope dinamis (ddl/50) — katalog → pemberian → nilai          */
/* Evaluator: DataScopeService.scopeValues/scopeFilter (core/rbac).   */
/* ================================================================== */

/** Operator pembanding dimensi scope — v1 hanya whitelist 'in'. */
export const scopeOperatorSchema = z.enum(["in"], {
  message: "DS-OP-401: operator hanya 'in' (whitelist) untuk v1.",
});
export type ScopeOperator = z.infer<typeof scopeOperatorSchema>;

/**
 * View satu definisi dimensi scope (core_scope_definitions + module_id).
 * target_table/target_field = registry UI/validasi — evaluator tidak pernah
 * menyusun SQL dari string DB.
 */
export const scopeDefinitionViewSchema = z.object({
  id: z.number().int().positive(),
  /** Modul pemilik definisi (FK core_modules). */
  module_id: z.number().int().positive(),
  /** Kunci pendek dipakai kode — mis. 'storages'. */
  scope_key: z.string().min(1).max(50),
  /** Label UI — mis. "Storage Gudang". */
  label: z.string().min(3).max(100),
  description: z.string().max(300),
  target_table: z.string().min(1).max(100),
  target_field: z.string().min(1).max(100),
  operator: scopeOperatorSchema,
  is_active: z.boolean(),
  /** Optimistic locking If-Match (PATCH definisi). */
  version: z.number().int().min(0),
  created_at: isoDateTimeSchema,
});
export type ScopeDefinitionView = z.infer<typeof scopeDefinitionViewSchema>;

/** Kebab-case: huruf kecil di depan, segmen [a-z0-9] dipisah tanda hubung. */
const KEBAB_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/** Body POST /system/datascope/definitions — katalog dimensi scope baru. */
export const scopeDefinitionCreateSchema = z.object({
  /** Modul pemilik definisi — opsional; default modul 'system' di service. */
  module_id: z
    .number({ message: "DS-MODULE-401: module_id harus angka." })
    .int({ message: "DS-MODULE-401: module_id harus bilangan bulat." })
    .positive({ message: "DS-MODULE-401: module_id harus >= 1." })
    .optional(),
  scope_key: z
    .string({ message: "DS-KEY-401: scope_key wajib diisi." })
    .regex(KEBAB_RE, {
      message:
        "DS-KEY-402: scope_key harus kebab-case ([a-z0-9], pisah tanda hubung), mis. 'storages'.",
    })
    .max(50, { message: "DS-KEY-403: scope_key maksimal 50 karakter." }),
  label: z
    .string({ message: "DS-LABEL-401: label wajib diisi." })
    .min(3, { message: "DS-LABEL-402: label minimal 3 karakter." })
    .max(100, { message: "DS-LABEL-403: label maksimal 100 karakter." }),
  description: z
    .string({ message: "DS-DESC-401: description harus teks." })
    .max(300, { message: "DS-DESC-402: description maksimal 300 karakter." })
    .optional(),
  target_table: z
    .string({ message: "DS-TABLE-401: target_table wajib diisi (registry)." })
    .min(1, { message: "DS-TABLE-401: target_table wajib diisi (registry)." })
    .max(100, { message: "DS-TABLE-402: target_table maksimal 100 karakter." }),
  target_field: z
    .string({ message: "DS-FIELD-401: target_field wajib diisi (registry)." })
    .min(1, { message: "DS-FIELD-401: target_field wajib diisi (registry)." })
    .max(100, { message: "DS-FIELD-402: target_field maksimal 100 karakter." }),
});
export type ScopeDefinitionCreateInput = z.infer<typeof scopeDefinitionCreateSchema>;

/** Body PATCH definisi — bentuk sama dengan create (semua opsional). */
export const scopeDefinitionUpdateSchema = z.object({
  label: z
    .string({ message: "DS-LABEL-401: label harus teks." })
    .min(3, { message: "DS-LABEL-402: label minimal 3 karakter." })
    .max(100, { message: "DS-LABEL-403: label maksimal 100 karakter." })
    .optional(),
  /** scope_key baru — divalidasi ulang unik (modul, key) di backend. */
  scope_key: z
    .string({ message: "DS-KEY-401: scope_key harus teks." })
    .max(50, { message: "DS-KEY-402: scope_key maksimal 50 karakter." })
    .optional(),
  /** Pindah modul pemilik (FK core_modules). */
  module_id: z
    .number({ message: "DS-MODULE-401: module_id harus angka." })
    .int()
    .positive({ message: "DS-MODULE-402: module_id harus positif." })
    .optional(),
  target_table: z
    .string({ message: "DS-TABLE-401: target_table harus teks." })
    .max(100, { message: "DS-TABLE-402: target_table maksimal 100 karakter." })
    .optional(),
  target_field: z
    .string({ message: "DS-FIELD-401: target_field harus teks." })
    .max(100, { message: "DS-FIELD-402: target_field maksimal 100 karakter." })
    .optional(),
  description: z
    .string({ message: "DS-DESC-401: description harus teks." })
    .max(300, { message: "DS-DESC-402: description maksimal 300 karakter." })
    .optional(),
  is_active: z.boolean({ message: "DS-ACTIVE-401: is_active harus boolean." }).optional(),
});
export type ScopeDefinitionUpdateInput = z.infer<typeof scopeDefinitionUpdateSchema>;

/**
 * View satu pemberian scope (core_scope_assignments) + ringkasan:
 * role_name/username hasil JOIN; value_count = jumlah nilai whitelist.
 */
/** Metadata kolom tampilan opsi (hasil introspeksi struktur tabel rujukan). */
export const scopeOptionColumnSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
});
export type ScopeOptionColumn = z.infer<typeof scopeOptionColumnSchema>;

/**
 * Baris opsi nilai whitelist — DINAMIS mengikuti struktur tabel rujukan
 * definisi (ddl/50): selalu ada `value` (PK, disimpan ke whitelist) +
 * kolom-kolom tampilan sesuai `columns` respons.
 */
export const scopeOptionRowSchema = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.null()]),
);
export type ScopeOptionRow = z.infer<typeof scopeOptionRowSchema>;

export const scopeAssignmentViewSchema = z.object({
  id: z.number().int().positive(),
  definition_id: z.number().int().positive(),
  /** Tepat salah satu terisi (CHECK XOR DB) — null = subjek satunya. */
  role_id: z.number().int().positive().nullable(),
  user_id: z.number().int().positive().nullable(),
  role_name: z.string().nullable(),
  username: z.string().nullable(),
  is_active: z.boolean(),
  note: z.string().max(200),
  /** Jumlah nilai whitelist (core_scope_values) milik assignment ini. */
  value_count: z.number().int().min(0),
  /** Optimistic locking If-Match (PATCH assignment). */
  version: z.number().int().min(0),
  /** Whitelist nilai tersimpan — untuk seeding UI Kelola Nilai. */
  values: z.array(z.string()).default([]),
});
export type ScopeAssignmentView = z.infer<typeof scopeAssignmentViewSchema>;

/** Body POST /system/datascope/assignments — pemberian ke role ATAU user. */
export const scopeAssignmentUpsertSchema = z
  .object({
    definition_id: z
      .number({ message: "DS-DEF-401: definition_id harus angka." })
      .int({ message: "DS-DEF-401: definition_id harus bilangan bulat." })
      .positive({ message: "DS-DEF-402: definition_id harus >= 1." }),
    role_id: z
      .number({ message: "DS-ROLE-401: role_id harus angka." })
      .int({ message: "DS-ROLE-401: role_id harus bilangan bulat." })
      .positive({ message: "DS-ROLE-402: role_id harus >= 1." })
      .nullable()
      .optional(),
    user_id: z
      .number({ message: "DS-USER-401: user_id harus angka." })
      .int({ message: "DS-USER-401: user_id harus bilangan bulat." })
      .positive({ message: "DS-USER-402: user_id harus >= 1." })
      .nullable()
      .optional(),
    note: z
      .string({ message: "DS-NOTE-401: note harus teks." })
      .max(200, { message: "DS-NOTE-402: note maksimal 200 karakter." })
      .optional(),
  })
  .superRefine((val, ctx) => {
    // CHECK core_scope_assignments_subject_required — subjek XOR.
    if ((val.role_id == null) === (val.user_id == null)) {
      ctx.addIssue({
        code: "custom",
        path: ["role_id"],
        message: "DS-SUBJECT-401: tepat satu subjek wajib — role_id ATAU user_id.",
      });
    }
  });
export type ScopeAssignmentUpsertInput = z.infer<typeof scopeAssignmentUpsertSchema>;

/** Body PATCH assignment — semua opsional (is_active/note). */
export const scopeAssignmentUpdateSchema = z.object({
  is_active: z.boolean({ message: "DS-ACTIVE-401: is_active harus boolean." }).optional(),
  note: z
    .string({ message: "DS-NOTE-401: note harus teks." })
    .max(200, { message: "DS-NOTE-402: note maksimal 200 karakter." })
    .optional(),
});
export type ScopeAssignmentUpdateInput = z.infer<typeof scopeAssignmentUpdateSchema>;

/**
 * Body PUT /system/datascope/assignments/:id/values — REPLACE himpunan
 * nilai whitelist (bulk: hapus fisik yang tak ada di payload + sisip baru).
 * `value` = id baris target sebagai teks (generik lintas tipe PK).
 */
export const scopeValuesSetSchema = z.object({
  assignment_id: z
    .number({ message: "DS-ASG-401: assignment_id harus angka." })
    .int({ message: "DS-ASG-401: assignment_id harus bilangan bulat." })
    .positive({ message: "DS-ASG-402: assignment_id harus >= 1." }),
  values: z
    .array(
      z
        .string({ message: "DS-VAL-401: tiap nilai harus teks (id baris target)." })
        .min(1, { message: "DS-VAL-402: nilai tidak boleh kosong." })
        .max(50, { message: "DS-VAL-403: nilai maksimal 50 karakter." }),
      { message: "DS-VAL-404: values harus array teks." },
    )
    .max(500, { message: "DS-VAL-405: maksimal 500 nilai per assignment." }),
});
export type ScopeValuesSetInput = z.infer<typeof scopeValuesSetSchema>;
