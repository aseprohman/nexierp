/**
 * API fitur PERAN & KATALOG PERMISSION (roles+permission) — master role,
 * grant SET permission per role (REPLACE), katalog permission (baca + mutasi
 * + junction permission↔route) & pratinjau permission string.
 * Pindah VERBATIM dari seksi "Roles", "Katalog permission & grant role",
 * "Permission string per role" & "Katalog permission — mutasi" di `api.ts`
 * monolit (plus helper `fetchBackendRoles`/`resolveRoleId` dari seksi
 * "Helper kecil" — hanya dipakai fitur users/roles).
 *
 * SATU-SUMBER: tipe leaf = `z.infer` view/input schema `@nexierp/schemas`
 * (core/*). Backend v2 (route-centric) mengembalikan bentuk berbeda di
 * beberapa titik; SEMUA pemetaan dilakukan DI SINI, bukan di komponen:
 *
 *  - role v2 `role` (bukan `name`) → view `label`.
 *  - permission v2 = string 4-segmen `{modul}.{fitur}.{controller}.{action}`
 *    (tanpa matrix 8-aksi per-aksi enum).
 *
 * Konsep otorisasi v2 (satu-satunya yang diekspos di sini):
 *  - permission = KATALOG string kode, satu per endpoint
 *    (`fetchPermissionCatalog`);
 *  - role MENYANDANG permission — REPLACE penuh via
 *    `replaceRolePermissions` (PUT /system/roles/:id/permissions);
 *  - pengecualian individual = override per-user PER SET PERMISSION
 *    (grant/deny + expiry) — SATU PINTU terpisah di
 *    `api/user-overrides-api.ts` (bukan di file ini).
 */

import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api-client";
import {
  type CreatePermissionInput,
  type CreateRoleInput,
  type PermissionView,
  type RoleView,
} from "@nexierp/schemas";
import { apiGetAll } from "@/modules/core/api";

/* ================================================================== */
/* Kontrak input & baris publik fitur (dipakai komponen + hook)        */
/* ================================================================== */

/** View role UI — proyeksi RoleView paket: kolom `role` (label DDL) direname
 *  `label` tampilan; `memberCount` diisi `fetchRoles`. */
export interface SystemRole extends Omit<RoleView, "role" | "memberCount"> {
  label: string;
}

/** Baris katalog permission v2 (`GET /system/permissions`) — proyeksi
 *  PermissionView paket + alias `code` (= `name`, identitas SET bertitik). */
export type PermissionCatalogRow = Omit<
  PermissionView,
  "moduleKey" | "createdAt"
> & {
  code: string;
  moduleKey: string | null;
};

/** Pratinjau permission string satu role — backend tidak menyimpan
 *  `compiled_at` (ddl/21), `compiledAt` = waktu pengambilan. */
export interface RolePermissionSetSummary {
  roleCode: string;
  permissions: string[];
  compiledAt: string;
}

/* ================================================================== */
/* Helper kecil (dipakai lintas fitur users/roles)                     */
/* ================================================================== */

/** Ambil daftar role backend — dipakai mapper kode role → id. */
export async function fetchBackendRoles(): Promise<RoleView[]> {
  return apiGet<RoleView[]>("/system/roles");
}

/** Resolusi kode role → id backend (Error deskriptif bila tak ada). */
export async function resolveRoleId(roleCode: string): Promise<number> {
  const roles = await fetchBackendRoles();
  const role = roles.find((r) => r.code === roleCode);
  if (!role) throw new Error(`Role '${roleCode}' tidak ditemukan`);
  return role.id;
}

/* ================================================================== */
/* Mapper bentuk backend → view frontend                               */
/* ================================================================== */

/** RoleView v2 (`role`) → view frontend (`label`). */
export function roleToView(r: RoleView): SystemRole {
  return {
    id: r.id,
    code: r.code,
    label: r.role,
    description: r.description,
    isSystem: r.isSystem,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

/* ================================================================== */
/* Roles                                                               */
/* ================================================================== */

export async function fetchRoles(): Promise<
  (SystemRole & { memberCount: number })[]
> {
  const rows = await fetchBackendRoles();
  return rows.map((r) => ({
    ...roleToView(r),
    memberCount: r.memberCount ?? 0,
  }));
}

export async function createRole(input: CreateRoleInput): Promise<SystemRole> {
  const created = await apiPost<RoleView>("/system/roles", {
    code: input.code,
    role: input.role, // v2: kolom `role` = label tampilan
    description: input.description,
  });
  return roleToView(created);
}

/* ================================================================== */
/* Katalog permission & grant role — konsep v2 (route-centric)         */
/* ================================================================== */

/**
 * Katalog 8 aksi v1 DIHAPUS — konsep RBAC v1 tidak ada di backend v2
 * (route-centric). Katalog yang benar = `fetchPermissionCatalog()`
 * (GET /system/permissions).
 */

/**
 * Katalog permission v2 — satu permission string per endpoint backend.
 * Di-loop sampai halaman terakhir (paginasi server, maks 200/hal).
 */
export async function fetchPermissionCatalog(): Promise<
  PermissionCatalogRow[]
> {
  const rows = await apiGetAll<PermissionView>("/system/permissions");
  return rows
    .map((p): PermissionCatalogRow => ({
      id: p.id,
      code: p.name,
      name: p.name,
      routeCount: p.routeCount ?? 0,
      description: p.description,
      moduleKey: p.moduleKey,
      status: p.status,
      isSystem: p.isSystem,
    }))
    .sort((a, b) => a.code.localeCompare(b.code));
}

/**
 * Id SET permission (core_permissions) yang SAAT INI di-grant ke satu role —
 * baca junction core_role_permissions via GET /system/roles/:id/permission-sets.
 * Sumber state checked editor izin role: grant role = id SET (bukan code
 * route — GET /:id/permissions hanya kode hasil resolve junction).
 */
export async function fetchRoleGrantedPermissionIds(
  roleCode: string,
): Promise<number[]> {
  const roleId = await resolveRoleId(roleCode);
  return apiGet<number[]>(`/system/roles/${roleId}/permission-sets`);
}

/**
 * SIMPAN izin role — REPLACE penuh: kirim daftar id permission yang
 * di-grant, backend mengganti SELURUH grant role dengan daftar ini
 * (permission lama di luar daftar dicabut). Setelahnya permission string
 * role ter-compile ulang di server.
 */
export async function replaceRolePermissions(
  roleCode: string,
  permissionIds: number[],
): Promise<void> {
  const roleId = await resolveRoleId(roleCode);
  await apiPut(`/system/roles/${roleId}/permissions`, { permissionIds });
}

/* ================================================================== */
/* Permission string per role (pratinjau UI Manajemen/Role)            */
/* ================================================================== */

/** Array permission string v2 milik satu role — dikompilasi on-the-fly oleh
 *  backend (tidak ada kolom compiled_at); `compiledAt` = waktu ambil. */
export async function fetchRolePermissionSet(
  roleCode: string,
): Promise<RolePermissionSetSummary> {
  const roleId = await resolveRoleId(roleCode);
  // Endpoint mengembalikan ARRAY OF STRING (code ter-compile, ddl/21 —
  // core_permissions tak lagi punya kolom code). Terima kedua bentuk agar
  // aman terhadap respons lama/objek.
  const perms = await apiGet<Array<string | { code?: string }>>(
    `/system/roles/${roleId}/permissions`,
  );
  return {
    roleCode,
    permissions: perms
      .map((p) => (typeof p === "string" ? p : p?.code))
      .filter((c): c is string => typeof c === "string" && c.length > 0)
      .sort((a, b) => a.localeCompare(b)),
    compiledAt: new Date().toISOString(),
  };
}

/* ================================================================== */
/* Katalog permission — mutasi + junction permission↔route             */
/* ================================================================== */

/** Wire PermissionView → baris katalog (alias `code` = `name`). */
function permissionToRow(p: PermissionView): PermissionCatalogRow {
  return {
    id: p.id,
    code: p.name,
    name: p.name,
    description: p.description,
    moduleKey: p.moduleKey,
    status: p.status,
    isSystem: p.isSystem,
    routeCount: p.routeCount,
  };
}

/** Input buat permission baru (POST /system/permissions — status default aktif). */
export async function createPermission(
  input: CreatePermissionInput,
): Promise<PermissionCatalogRow> {
  const created = await apiPost<PermissionView>("/system/permissions", {
    name: input.name,
    description: input.description || undefined,
  });
  return permissionToRow(created);
}

/** Edit permission — name/description `null` = bersihkan; status aktif/nonaktif. */
export async function updatePermission(
  id: number,
  input: {
    name?: string | null;
    description?: string | null;
    status?: PermissionCatalogRow["status"];
  },
): Promise<PermissionCatalogRow> {
  const body: Record<string, unknown> = {};
  if (input.name !== undefined) body.name = input.name;
  if (input.description !== undefined) body.description = input.description;
  if (input.status !== undefined) body.status = input.status;
  return permissionToRow(
    await apiPatch<PermissionView>(`/system/permissions/${id}`, body),
  );
}

/** Hapus permission dari katalog — 409 bila masih dipakai (grant/junction). */
export async function deletePermission(id: number): Promise<void> {
  await apiDelete(`/system/permissions/${id}`);
}

/**
 * Sambungkan permission ke sekumpulan route — REPLACE penuh junction
 * (PUT /system/permissions/:id/routes). Backend mewajibkan `permissionCode`
 * body untuk validasi kecocokan dengan baris katalog.
 */
export async function assignPermissionRoutes(
  permissionId: number,
  permissionCode: string,
  routeIds: number[],
): Promise<number[]> {
  const { routeIds: ids } = await apiPut<{ routeIds: number[] }>(
    `/system/permissions/${permissionId}/routes`,
    { permissionCode, routeIds },
  );
  return ids;
}
