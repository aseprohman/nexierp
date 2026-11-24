/**
 * Lapisan API modul System & Authorization — SELURUH data dari backend
 * NestJS-PostgreSQL (tanpa penyimpanan lokal, tanpa flag sumber data).
 *
 * Seksi fitur tinggal di `api/<fitur>-api.ts`; file ini menyimpan util wire
 * bersama (`qs`, `apiGetAll`, `fetchSecurityPage`/`SecurityPage`) & BARREL
 * re-ekspor seluruh fitur.
 * Pemetaan backend → view kini hidup di file fitur masing-masing
 * (users/roles di `api/users-api.ts`, `api/roles-api.ts`,
 * override per-user di `api/user-overrides-api.ts`).
 *
 * SATU-SUMBER: tipe leaf = `z.infer` view/input schema `@nexierp/schemas`
 * (core/*). Backend v2 (route-centric) mengembalikan bentuk berbeda di
 * beberapa titik; SEMUA pemetaan dilakukan di file fiturnya, bukan di komponen:
 *
 *  - user v2 `roles: [{code, role}]` → `primaryRoleCode` / `roleLabel` /
 *    `extraRoles` (label, slice(1)) yang diharapkan halaman Pengguna.
 *  - role v2 `role` (bukan `name`) → view `label`.
 *  - permission v2 = string 4-segmen `{modul}.{fitur}.{controller}.{action}`
 *    (tanpa matrix 8-aksi per-aksi enum) → grid `EffectiveGridRow` penuh
 *    (APP_MODULE_KEYS × PERMISSION_ORDER, `source: role_global|deny`) agar
 *    tetap ter-render benar oleh `chunkRows` di halaman Pengguna.
 *  - pagination backend `{page, limit, total, totalPages}` (maks 200/halaman)
 *    → di-loop sampai halaman terakhir agar paritas dengan mock (tanpa paging).
 *
 * Konsep otorisasi v2 (satu-satunya yang diekspos di sini):
 *  - permission = KATALOG string kode, satu per endpoint
 *    (`fetchPermissionCatalog`);
 *  - role MENYANDANG permission — REPLACE penuh via
 *    `replaceRolePermissions` (PUT /system/roles/:id/permissions);
 *  - pengecualian individual = override per-user PER SET PERMISSION
 *    (grant/deny + expiry) — SATU PINTU terpisah di
 *    `api/user-overrides.ts` (bukan di file ini).
 * Konsep RBAC v1 yang dihapus backend v2 (matrix 8-aksi global, izin per
 * fitur/subfitur, feature-access) TIDAK lagi punya fungsi di lapisan ini.
 */

import { apiRequest } from "@/lib/api-client";

/* ================================================================== */
/* Helper kecil                                                        */
/* ================================================================== */

/** Batas pagination backend (MAX_LIMIT PageRequest). */
export const PAGE_LIMIT = 200;

/** Bangun query string — lewati undefined/"" agar filter opsional bersih. */
export function qs(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") sp.set(key, String(value));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/**
 * GET list ber-paginasi → KUMPULAN SEMUA baris (loop `meta.totalPages`)
 * — paritas dengan mock yang selalu mengembalikan seluruh data.
 */
export async function apiGetAll<T>(
  path: string,
  params: Record<string, string | number | undefined> = {},
): Promise<T[]> {
  const first = await apiRequest<T[]>(
    `${path}${qs({ ...params, page: 1, limit: PAGE_LIMIT })}`,
  );
  const rows = [...first.data];
  const totalPages = first.meta?.totalPages ?? 1;
  for (let page = 2; page <= totalPages; page++) {
    const next = await apiRequest<T[]>(
      `${path}${qs({ ...params, page, limit: PAGE_LIMIT })}`,
    );
    rows.push(...next.data);
  }
  return rows;
}

/* ================================================================== */
/* Halaman generik hasil paging server (live-tabel-server) — util wire  */
/* bersama: dipakai tabel Registry, Pengguna & seluruh tabel Security.  */
/* ================================================================== */

/** Halaman generik hasil paging server — baris view paket + meta. */
export interface SecurityPage<T> {
  rows: T[];
  total: number;
  totalPages: number;
}

/**
 * GET satu halaman endpoint security ber-meta. `sort` kosong = default
 * deterministik milik pemanggil (dikirim eksplisit, jangan andalkan urutan
 * natural tabel).
 */
export async function fetchSecurityPage<T>(
  path: string,
  opts: {
    page: number;
    pageSize: number;
    sort?: string;
    search?: string;
    filters?: Record<string, string | undefined>;
  },
): Promise<SecurityPage<T>> {
  const sp = new URLSearchParams();
  sp.set("page", String(opts.page));
  sp.set("limit", String(opts.pageSize));
  if (opts.sort) sp.set("sort", opts.sort);
  if (opts.search) sp.set("search", opts.search);
  for (const [k, v] of Object.entries(opts.filters ?? {})) {
    if (v !== undefined && v !== "") sp.set(`filter[${k}]`, v);
  }
  const { data, meta } = await apiRequest<T[]>(`${path}?${sp.toString()}`);
  const rows = Array.isArray(data) ? data : [];
  return {
    rows,
    total: meta?.total ?? rows.length,
    totalPages: meta?.totalPages ?? 1,
  };
}

/* ================================================================== */
/* Barrel fitur                                                        */
/* ------------------------------------------------------------------ */
/* SELURUH seksi fitur sudah dipindah ke `api/<fitur>-api.ts`; file ini  */
/* BARREL murni — re-ekspor simbol fitur supaya konsumen                 */
/* `@/modules/core/api` tetap satu pintu.                                */
/* ================================================================== */

export * from "@/modules/core/api/data-scope-api";
export * from "@/modules/core/api/features-api";
export * from "@/modules/core/api/menus-api";
export * from "@/modules/core/api/modules-api";
export * from "@/modules/core/api/overview-api";
export * from "@/modules/core/api/registry-api";
export * from "@/modules/core/api/roles-api";
export * from "@/modules/core/api/user-overrides-api";
export * from "@/modules/core/api/users-api";
