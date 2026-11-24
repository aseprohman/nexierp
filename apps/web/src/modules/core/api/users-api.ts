/**
 * API fitur PENGGUNA (users) — daftar/detail akun, aksi keamanan baris,
 * editor role user (junction core_users_roles) & resolusi izin efektif
 * (grid modul × aksi). Pindah VERBATIM dari seksi "Users", "Resolusi izin
 * efektif" & mapper terkait di `api.ts` monolit (plus `assignUserRoles` —
 * endpoint pengguna yang kebetulan menumpang seksi Menu).
 *
 * SATU-SUMBER: tipe leaf = `z.infer` view/input schema `@nexierp/schemas`
 * (core/*). Backend v2 (route-centric) mengembalikan bentuk berbeda di
 * beberapa titik; SEMUA pemetaan dilakukan DI SINI, bukan di komponen:
 *
 *  - user v2 `roles: [{code, role}]` → `primaryRoleCode` / `roleLabel` /
 *    `extraRoles` (label, slice(1)) yang diharapkan halaman Pengguna.
 *  - permission v2 = string 4-segmen `{modul}.{fitur}.{controller}.{action}`
 *    (tanpa matrix 8-aksi per-aksi enum) → grid `EffectiveGridRow` penuh
 *    (APP_MODULE_KEYS × PERMISSION_ORDER, `source: role_global|deny`) agar
 *    tetap ter-render benar oleh `chunkRows` di halaman Pengguna.
 */

import { apiGet, apiPatch, apiPost, apiPut } from "@/lib/api-client";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import {
  APP_MODULE_KEYS,
  PERMISSION_ORDER,
  type EffectiveGridRow,
  type PermissionAction,
  type RoleView,
  type SessionRow,
  type UserDetail,
  type UserMfa,
  type UserOverrideView,
  type UserRoleAssignment,
  type UserView,
} from "@nexierp/schemas";
import { apiGetAll, fetchSecurityPage, type SecurityPage } from "@/modules/core/api";
import { roleToView, type SystemRole } from "@/modules/core/api/roles-api";

/* ================================================================== */
/* Kontrak input & baris publik fitur (dipakai komponen + hook)        */
/* ================================================================== */

/** Baris halaman Pengguna — proyeksi UserView paket: `roles[0]` diangkat
 *  jadi `primaryRoleCode`/`roleLabel`, sisanya label role tambahan. */
export type UserRow = Omit<UserView, "roles"> & {
  primaryRoleCode: string;
  roleLabel: string;
  extraRoles: string[];
};

/** Input form buat user baru (halaman Pengguna) — `roleIds` = id role publik
 *  (`fetchRolesPublic`, MULTI-ROLE minimal 1); `name` dikirim wire sebagai
 *  `fullName` (`createUserSchema` paket). */
export interface CreateUserFormInput {
  username: string;
  name: string;
  email: string;
  department: string;
  roleIds: number[];
}

/** Detail user UI — proyeksi UserDetail paket: `user` → UserRow,
 *  `rolePermissions` (SET via junction role) → badge tab Izin,
 *  `effectivePermissions` (string[]) → grid `EffectiveGridRow`. */
export interface UserDetailUi {
  user: UserRow;
  extraRoles: UserRoleAssignment[];
  /** Izin dari Role — nama SET yang dipegang via junction role (RBAC v2). */
  rolePermissions: string[];
  effectivePermissions: EffectiveGridRow[];
  overrides: UserOverrideView[];
  sessions: SessionRow[];
  mfa: UserMfa | null;
}

/* ================================================================== */
/* Mapper bentuk backend → view frontend                               */
/* ================================================================== */

/** UserView v2 → baris halaman Pengguna (primary role = roles[0]). */
function userToRow(u: UserView): UserRow {
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    email: u.email,
    primaryRoleCode: u.roles[0]?.code ?? "",
    roleLabel: u.roles[0]?.role ?? "",
    department: u.department,
    isActive: u.isActive,
    passwordChangedAt: u.passwordChangedAt,
    mustChangePassword: u.mustChangePassword,
    failedLoginAttempts: u.failedLoginAttempts,
    lockedUntil: u.lockedUntil,
    mfaEnabled: u.mfaEnabled,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    extraRoles: u.roles.slice(1).map((r) => r.role),
  };
}

/**
 * Aksi 8-enum v1 yang setara dengan segmen AKSI permission string v2
 * (`{modul}.{fitur}.{controller}.{action}` — action = nama method handler,
 * sering HTTP verb). Heuristik kata kerja, deterministik.
 */
function actionOfPermissionCode(code: string): PermissionAction {
  const action = (code.split(".").pop() ?? "").toLowerCase();
  if (action.startsWith("export")) return "export";
  if (action.startsWith("delete") || action.startsWith("remove"))
    return "delete";
  if (
    action.startsWith("create") ||
    action.startsWith("add") ||
    action.startsWith("post")
  )
    return "create";
  if (action.startsWith("approve")) return "approve";
  if (action.startsWith("void")) return "void";
  if (
    action.startsWith("update") ||
    action.startsWith("edit") ||
    action.startsWith("set") ||
    action.startsWith("save") ||
    action.startsWith("replace") ||
    action.startsWith("enable") ||
    action.startsWith("disable") ||
    action.startsWith("assign") ||
    action.startsWith("revoke") ||
    action.startsWith("upload") ||
    action.startsWith("reset") ||
    action.startsWith("unlock") ||
    action.startsWith("reload") ||
    action.startsWith("patch") ||
    action.startsWith("put")
  ) {
    return "edit";
  }
  // view/list/get/me/check/detail/tiers/stats/login/logout/… → baca.
  return "view";
}

/**
 * Daftar permission string v2 → grid izin efektif PENUH
 * (APP_MODULE_KEYS × PERMISSION_ORDER) — `chunkRows` halaman Pengguna
 * memotong list tiap 8 sel, sehingga grid wajib lengkap seperti versi lama
 * `resolveEffective`. Permission berakar di luar APP_MODULE_KEYS
 * (auth, health — infrastruktur) tidak masuk grid modul ERP.
 */
function effectiveGrid(codes: string[]): EffectiveGridRow[] {
  const granted = new Map<string, Set<PermissionAction>>();
  for (const code of codes) {
    const root = code.split(".")[0];
    if (!(APP_MODULE_KEYS as string[]).includes(root)) continue;
    const set = granted.get(root) ?? new Set<PermissionAction>();
    set.add(actionOfPermissionCode(code));
    granted.set(root, set);
  }
  const rows: EffectiveGridRow[] = [];
  for (const moduleKey of APP_MODULE_KEYS) {
    for (const permissionCode of PERMISSION_ORDER) {
      const ok = granted.get(moduleKey)?.has(permissionCode) ?? false;
      rows.push({
        moduleKey,
        permissionCode,
        granted: ok,
        source: ok ? "role_global" : "deny",
      });
    }
  }
  return rows;
}

/* ================================================================== */
/* Resolusi izin efektif — port resolveEffective                       */
/* ================================================================== */

export async function resolveEffective(
  userId: number,
): Promise<EffectiveGridRow[]> {
  const detail = await apiGet<UserDetail>(`/system/users/${userId}`);
  return effectiveGrid(detail.effectivePermissions);
}

/* ================================================================== */
/* Users                                                               */
/* ================================================================== */

export async function fetchUsers(): Promise<UserRow[]> {
  const rows = await apiGetAll<UserView>("/system/users");
  return rows
    .map(userToRow)
    .sort((a, b) => a.username.localeCompare(b.username));
}

/**
 * SATU halaman Pengguna — pola LIVE-TABEL-SERVER untuk tabel halaman
 * Pengguna: GET /system/users dengan `page&limit&sort&filter[q]&filter[role]`
 * (paginasi + filter + sort dikerjakan backend, TANPA fetch-all).
 *  - `sort` snake_case di-whitelist backend (`username, name, created_at,
 *    updated_at`) — field asing → 400 VAL-400; default `username`.
 *  - `filter[role]` = kode role → user PEMEGANG role itu (utama/extra);
 *    `filter[q]` = ilike username/name/email.
 * Error 400 (sort di luar whitelist) diteruskan ke pemanggil — ditampilkan
 * sebagai toast; tabel tetap tampil via keepPreviousData.
 */
export function fetchUsersPage(
  filter: { q?: string; role?: string; sort?: string } = {},
  page = 1,
  pageSize: number = DEFAULT_PAGE_SIZE,
): Promise<SecurityPage<UserRow>> {
  return fetchSecurityPage<UserView>("/system/users", {
    page,
    pageSize,
    sort: filter.sort || "username",
    filters: { q: filter.q, role: filter.role },
  }).then((res) => ({
    rows: res.rows.map(userToRow),
    total: res.total,
    totalPages: res.totalPages,
  }));
}

/** Ringkas untuk dropdown — view tanpa memberCount. */
export async function fetchRolesPublic(): Promise<SystemRole[]> {
  const rows = await apiGet<RoleView[]>("/system/roles/public");
  return rows.map(roleToView);
}

export async function fetchUserDetail(userId: number): Promise<UserDetailUi> {
  const detail = await apiGet<UserDetail>(`/system/users/${userId}`);
  const primaryCode = detail.user.roles[0]?.code ?? "";
  return {
    user: userToRow(detail.user),
    // Backend memuat SEMUA role di junction — "role tambahan" = bukan primary.
    extraRoles: detail.extraRoles.filter((r) => r.roleCode !== primaryCode),
    rolePermissions: detail.rolePermissions ?? [],
    effectivePermissions: effectiveGrid(detail.effectivePermissions),
    overrides: detail.overrides,
    sessions: [...detail.sessions].sort((a, b) =>
      b.loginAt.localeCompare(a.loginAt),
    ),
    mfa: detail.mfa,
  };
}

export async function createUser(input: CreateUserFormInput): Promise<UserRow> {
  const created = await apiPost<UserView>("/system/users", {
    username: input.username,
    email: input.email,
    fullName: input.name,
    department: input.department,
    roleIds: input.roleIds,
    isActive: true,
  });
  return userToRow(created);
}

export async function setUserActive(
  userId: number,
  isActive: boolean,
): Promise<void> {
  await apiPatch(`/system/users/${userId}/active`, { isActive });
}

export async function resetUserPassword(userId: number): Promise<string> {
  // temporaryPassword dikosongkan → backend yang men-generate (port generator mock).
  const { temporaryPassword } = await apiPost<{ temporaryPassword: string }>(
    `/system/users/${userId}/password-reset`,
    {},
  );
  return temporaryPassword;
}

export async function unlockUser(userId: number): Promise<void> {
  await apiPost(`/system/users/${userId}/unlock`);
}

/* ================================================================== */
/* Editor role user — REPLACE junction core_users_roles                */
/* ================================================================== */

/**
 * REPLACE junction role user (PUT /system/users/:id/roles — `roleIds`
 * numerik, minimal satu). Respons = daftar role terpasang {code, role}.
 */
export async function assignUserRoles(
  userId: number,
  roleIds: number[],
): Promise<{ code: string; role: string }[]> {
  const { roles } = await apiPut<{ roles: { code: string; role: string }[] }>(
    `/system/users/${userId}/roles`,
    { roleIds },
  );
  return roles;
}

/* ================================================================== */
/* Sesi user (eks api/security-api — fitur security dipangkas)          */
/* ================================================================== */

/** Cabut sesi aktif user (POST /system/security/sessions/:id/revoke). */
export async function revokeSession(id: number): Promise<void> {
  await apiPost(`/system/security/sessions/${id}/revoke`);
}
