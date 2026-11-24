"use client";

import { create } from "zustand";
import { apiGet, apiPost, ApiError } from "@/lib/api-client";

/* ------------------------------------------------------------------ */
/* Bentuk sesi publik (dipakai konsumen store)                         */
/* ------------------------------------------------------------------ */

/** Info satu role pada sesi user. */
export interface SessionUserRoleInfo {
  code: string;
  label: string;
  isPrimary: boolean;
}

/** User sesi yang dikenal auth store (zustand) — role utama + daftar role. */
export interface SessionUser {
  /** PK user di backend. */
  id: number;
  username: string;
  name: string;
  /** KODE role utama (natural key core_roles.code) — untuk tampilan/perbandingan. */
  role: string;
  roleLabel: string;
  department: string;
  email: string;
  /** SEMUA role user (primary + junction). */
  roles: SessionUserRoleInfo[];
  loginAt: string;
  /**
   * id karyawan HR ter-link ke akun (`hr_karyawan.id_core_users`) dari
   * `/auth/me` — null/undefined bila akun belum ter-link (HR-BR06; dipakai
   * mandiri HR: check-in & pengajuan cuti milik sendiri).
   */
  idHrKaryawan?: number | null;
}

/**
 * Role adalah DATA (RBAC) — kode role dari tabel `core_roles` PostgreSQL,
 * bukan union TS. Satu user bisa memegang >1 role (lihat `SessionUser.roles`);
 * permission efektif user = gabungan permission string semua role-nya.
 */
export type Role = string;

/** Katalog aksi — paritas seed DDL-core (R11). */
export type Permission =
  | "view"
  | "create"
  | "edit"
  | "delete"
  | "approve"
  | "post"
  | "void"
  | "export";

/* ------------------------------------------------------------------ */
/* Kontrak backend NestJS — GET /auth/me                               */
/* ------------------------------------------------------------------ */

/** Satu role user dari backend (DB v2 — junction user×role). */
export interface MeRole {
  code: string;
  /** Nama tampilan role. */
  role: string;
  description: string;
}

/** Item menu RBAC dari backend (flat — disusun tree oleh sidebar library). */
export interface MeMenu {
  id: number;
  text: string;
  urlPath: string;
  order: number;
  parent: number | null;
  /** Nama ikon lucide (string `core_menus.icon`). */
  icon?: string | null;
  /** Link eksternal (urlPath kosong) — belum dikonsumsi sidebar. */
  externalHref?: string | null;
}

/**
 * View `GET /api/auth/me` — FLAT (bukan nested `{user}`): field user di
 * level atas, dikelompokkan `roles`/`permissions`/`menus`.
 * `permissions` berformat v2 `{modul}.{fitur}.{controller}.{action}`
 * (KEDALAMAN BEBAS), contoh: "system.rbac.users.update".
 */
export interface MeView {
  id: number;
  username: string;
  fullName: string;
  department: string;
  email: string;
  roles: MeRole[];
  permissions: string[];
  menus: MeMenu[];
  /** id hr_karyawan ter-link — null bila akun belum ter-link (HR-BR06). */
  idHrKaryawan?: number | null;
}

/** Map MeView (flat) → SessionUser agar konsumen komponen tidak berubah. */
function meToSessionUser(me: MeView): SessionUser {
  const primary = me.roles[0];
  return {
    id: me.id,
    username: me.username,
    name: me.fullName,
    role: primary?.code ?? me.username,
    roleLabel: primary?.role ?? me.username,
    department: me.department ?? "",
    email: me.email ?? "",
    roles: me.roles.map((r, i) => ({
      code: r.code,
      label: r.role,
      isPrimary: i === 0, // backend mengurutkan role utama lebih dulu
    })),
    loginAt: new Date().toISOString(),
    idHrKaryawan: me.idHrKaryawan ?? null,
  };
}

/** State kosong (logout) — semua field ikut tereset. */
function emptyAuthState(): Partial<AuthState> {
  return {
    user: null,
    role: null,
    permissions: [],
    roles: [],
    menus: [],
    ready: true,
  };
}

/* ------------------------------------------------------------------ */
/* Jembatan permission legacy (3 segmen) → v2 (4+ segmen)              */
/* ------------------------------------------------------------------ */

/**
 * HEURISTIC `can()` — murni dari permission string v2 (`/auth/me`):
 *
 * Permission LEGACY berformat `{modul}.{fitur}.{action}` (action baku:
 * view/create/edit/delete/approve/post/void/export), sedangkan permission
 * V2 berformat `{modul}.{fitur}.{controller}.{action}` dengan action bebas
 * (get/list/create/update/setActive/exportCsv/...). UI lama masih mengecek
 * string legacy, jadi dicocokkan dengan HEURISTIK:
 *
 * 1. Exact match `set.has(q)`, ATAU
 * 2. Family-match: query dipecah, `{modul}.{fitur}` (2 segmen pertama)
 *    dicocokkan sebagai SEGMEN interior code v2 (toleransi hyphen:
 *    `audit` ↔ `audit-trail`) + segmen terakhir cocok salah satu hint
 *    ACTION_HINTS (case-insensitive; alias `exportcsv` menangkap camelCase
 *    `exportCsv`; aksi v2-native seperti `update`/`list` memakai dirinya
 *    sendiri sebagai hint). Pencocokan per-segmen (bukan prefix string)
 *    karena slug fitur legacy ↔ v2 dapat bergeser grup —
 *    mis. `system.modules` ↔ `system.rbac.modules`.
 * 3. Query aksi saja (`"edit"`) → punya aksi itu di fitur mana pun.
 *
 * Catatan: heuristic ini ONE-WAY (legacy query → v2 set). Query modul yang
 * BELUM punya permission di backend (belum di-assign ke role) → false —
 * sengaja, tanpa jembatan data lokal.
 */
const ACTION_HINTS: Record<string, string[]> = {
  view: ["get", "list", "overview", "me", "stats", "detail"],
  create: ["create", "add", "post", "store", "assign"],
  edit: [
    "update",
    "edit",
    "patch",
    "set",
    "setactive",
    "assign",
    "replace",
    "enable",
    "disable",
    "revoke",
    "save",
  ],
  delete: ["delete", "remove"],
  export: ["export", "csv", "exportcsv"],
  approve: ["approve", "post", "void", "reload"],
  post: ["approve", "post", "void", "reload"],
  void: ["approve", "post", "void", "reload"],
};

/** Family-match query multi-segmen ke permission string v2. */
function canViaV2(v2: string[], query: string): boolean {
  if (v2.includes(query)) return true;
  const parts = query.split(".");
  if (parts.length < 3) return false;
  const action = parts[parts.length - 1].toLowerCase();
  const fitur = parts[1].toLowerCase();
  // Query beraksi v2-native (update/list/setActive/…) → hint = aksinya sendiri.
  const hints = ACTION_HINTS[action] ?? [action];
  if (!fitur) return false;
  return v2.some((code) => {
    const segs = code.toLowerCase().split(".");
    return (
      segs.length >= 3 &&
      segs.slice(1, -1).some((seg) => segMatch(seg, fitur)) &&
      hints.includes(segs[segs.length - 1])
    );
  });
}

/**
 * Cocokkan segmen fitur dengan toleransi pergeseran slug legacy ↔ v2 —
 * sama, atau relasi hyphen (`audit` ↔ `audit-trail`).
 */
function segMatch(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b}-`) || b.startsWith(`${a}-`);
}

/** Query aksi saja (`"edit"`) — punya aksi itu di fitur mana pun. */
function canActionV2(v2: string[], action: string): boolean {
  const hints = ACTION_HINTS[action];
  if (!hints) return false;
  return v2.some((code) =>
    hints.includes((code.split(".").pop() ?? "").toLowerCase()),
  );
}

/**
 * Cek izin terhadap permission string v2 user yang sedang login (dari
 * `/auth/me`, diambil dari state store — argumen `permissions` kompatibilitas
 * lama dan diabaikan):
 * - `can(perms, "system.users.edit")` → exact / family-match granular.
 * - `can(perms, "edit")`              → punya aksi itu di fitur mana pun
 *   (kompatibilitas pemakaian lama).
 */
export function can(
  permissions: string[] | undefined | null,
  permission: string,
): boolean {
  void permissions;
  if (!permission) return false;
  const v2 = useAuthStore.getState().permissions;
  if (!permission.includes("."))
    return canActionV2(v2, permission.toLowerCase());
  return canViaV2(v2, permission);
}

/**
 * Auth store — TETAP zustand (user, role, permission) — API-ONLY (G16:
 * satu sumber kebenaran data = backend PostgreSQL; tanpa penyimpanan lokal).
 *
 * Sesi via cookie httpOnly ruang backoffice (`nexierp_at`/`nexierp_rt` —
 * TERPISAH dari portal member `ecom_at`/`ecom_rt`, lihat
 * core/auth/shared/cookies.ts di API) — TANPA token di localStorage.
 * `permissions` = permission string v2 dari `/auth/me`; `roles`/`menus` =
 * data v2 penuh dari `/auth/me`. Error autentikasi dari backend (ApiError)
 * diteruskan ke pemanggil.
 */
export const AUTH_STORE_KEY = "nexierp-web-auth";
interface AuthState {
  user: SessionUser | null;
  /** Role utama user (primary_role_code). */
  role: Role | null;
  /** Permission string v2 dari /auth/me. */
  permissions: string[];
  /** Role v2 penuh dari /auth/me. */
  roles: MeRole[];
  /** Menu RBAC dari /auth/me. */
  menus: MeMenu[];
  /** true setelah upaya restore sesi selesai. */
  ready: boolean;
  login: (
    username: string,
    password: string,
  ) => Promise<{ ok: boolean; message?: string }>;
  logout: () => Promise<void>;
  restore: () => Promise<void>;
  /** Muat ulang permission string user aktif (mis. setelah RBAC/modul berubah). */
  refreshPermissions: () => Promise<void>;
}

const LEGACY_PERSIST_KEY = "nexaerp-auth"; // zustand-persist lama (localStorage)

function clearLegacyPersist() {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(LEGACY_PERSIST_KEY);
  }
}

async function fetchMe(): Promise<{ me: MeView; user: SessionUser }> {
  const me = await apiGet<MeView>("/auth/me");
  return { me, user: meToSessionUser(me) };
}

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  role: null,
  permissions: [],
  roles: [],
  menus: [],
  ready: false,

  login: async (username, password) => {
    clearLegacyPersist();
    try {
      // Cookie sesi di-set oleh respons login; body token diabaikan
      // (konvensi repo: TIDAK ADA token di localStorage).
      await apiPost("/auth/login", { username, password });
      const { me, user } = await fetchMe();
      set({
        user,
        role: user.role,
        permissions: me.permissions,
        roles: me.roles,
        menus: me.menus,
        ready: true,
      });
      return { ok: true };
    } catch (err) {
      // ApiError = backend menolak (kredensial salah, akun mati, validasi
      // gagal); network error = backend tidak terjangkau. Keduanya gagal login.
      if (err instanceof ApiError) {
        return { ok: false, message: err.message };
      }
      console.error("[auth] server autentikasi tidak terjangkau", err);
      return {
        ok: false,
        message: "Tidak dapat menghubungi server autentikasi.",
      };
    }
  },

  logout: async () => {
    try {
      await apiPost("/auth/logout"); // cookie di-clear oleh server
    } catch (err) {
      console.error("[auth] logout API gagal", err);
    }
    clearLegacyPersist();
    set(emptyAuthState());
  },

  restore: async () => {
    clearLegacyPersist();
    try {
      // Sesi dipulihkan dari cookie httpOnly via /auth/me (silent refresh
      // otomatis pada access token kedaluwarsa — lihat api-client).
      const { me, user } = await fetchMe();
      set({
        user,
        role: user.role,
        permissions: me.permissions,
        roles: me.roles,
        menus: me.menus,
        ready: true,
      });
    } catch {
      // 401 → memang belum login di backend (bukan error); network error →
      // backend mati. Keduanya = state kosong (tamu).
      set(emptyAuthState());
    }
  },

  refreshPermissions: async () => {
    try {
      const { me, user } = await fetchMe();
      useAuthStore.setState({
        user,
        role: user.role,
        permissions: me.permissions,
        roles: me.roles,
        menus: me.menus,
      });
    } catch (err) {
      console.error("[auth] refresh permission API gagal", err);
    }
  },
}));
