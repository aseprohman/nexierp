/**
 * Body kontrak auth — zod langsung (packages/schemas belum tersedia; kontrak
 * final akan dipindah ke schemas/core nanti tanpa mengubah bentuk).
 *
 * Refactor kind-folder: menampung pula tipe murni area auth — payload access
 * token (dari guards), `ReplyLike` (respons Fastify struktural), dan skema
 * body change-password (dulu inline di controller). Murni zod/tipe — tanpa
 * Nest, tanpa Drizzle.
 */
import { z } from "zod";

export const loginBodySchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

export const refreshBodySchema = z.object({
  refreshToken: z.string().min(1),
});

/** Body ganti password MANDIRI (POST /auth/change-password). */
export const changePasswordBodySchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6),
});

/** Body aktivasi akun (POST /auth/aktivasi) — token mentah dari tautan email. */
export const aktivasiBodySchema = z.object({
  token: z.string().min(10, "Token tidak valid").max(200),
});

/** Body kirim-ulang tautan aktivasi (POST /auth/aktivasi/kirim-ulang). */
export const kirimUlangAktivasiBodySchema = z.object({
  email: z.string().trim().email("Email tidak valid").max(150),
});

/** Respons register pasca aktivasi-email (ddl/81) — akun NONAKTIF dulu. */
export const registerResultSchema = z.object({
  email: z.string().min(1),
  status: z.literal("MENUNGGU_AKTIVASI"),
});

export type LoginBody = z.infer<typeof loginBodySchema>;
export type RefreshBody = z.infer<typeof refreshBodySchema>;
export type ChangePasswordBody = z.infer<typeof changePasswordBodySchema>;
export type AktivasiBody = z.infer<typeof aktivasiBodySchema>;
export type KirimUlangAktivasiBody = z.infer<typeof kirimUlangAktivasiBodySchema>;

/* Konstanta job sweep token auth (core_auth_tokens [SESSION] — ddl/81;
 * pola baku job ecom — interval ms dari env AUTH_TOKEN_SWEEP_INTERVAL_MS,
 * 0 = mati). */
export const AUTH_TOKEN_SWEEP_AWAL_MS = 15_000;
export const AUTH_TOKEN_SWEEP_MATI_MS = 60_000;

/** Payload access token yang di-issue AuthService.login/refresh. */
export interface AccessTokenPayload {
  sub: number;
  username: string;
  sid: number;
  /** Hanya ada pada refresh token. */
  jti?: string;
}

/** Reply Fastify struktural — pasang header Set-Cookie (bisa array). */
export interface ReplyLike {
  header(name: string, value: string | string[]): unknown;
}

/* ------------------------------------------------------------------ */
/* Skema respons (bentuk runtime `auth.service` — untuk dokumentasi     */
/* Swagger; validasi tetap tugas service, bukan zod).                   */
/* ------------------------------------------------------------------ */

/** Baris role di view sesi/me. */
export const sessionUserRoleSchema = z.object({
  code: z.string().min(1),
  role: z.string().min(1),
  description: z.string().nullable(),
});

/** Pasangan token yang dikembalikan login/refresh (TokenPairResult). */
export const tokenPairResultSchema = z.object({
  accessToken: z.string().min(10),
  refreshToken: z.string().min(10),
  tokenType: z.literal("Bearer"),
  /** Detik sampai access token kedaluwarsa. */
  expiresIn: z.number().int().positive(),
  session: z.object({
    sessionId: z.number().int().positive(),
    user: z.object({
      id: z.number().int().positive(),
      username: z.string().min(1),
      fullName: z.string().min(1),
      roles: z.array(sessionUserRoleSchema),
    }),
    /** Permission string efektif hasil compiler RBAC. */
    permissionSet: z.array(z.string()),
    loginAt: z.string().datetime({ offset: true }),
    expiresAt: z.string().datetime({ offset: true }),
  }),
});

/** Item menu `/auth/me` — datar, urut `order`; `parent` untuk susun tree di klien. */
const menuItemSchema = z.object({
  id: z.number().int().positive(),
  text: z.string().min(1),
  urlPath: z.string().nullable(),
  order: z.number().int().nullable(),
  parent: z.number().int().nullable(),
  /** Nama ikon lucide (string `core_menus.icon`) — dirender sidebar. */
  icon: z.string().nullable(),
  /** Link eksternal (url_path NULL) — belum dikonsumsi sidebar. */
  externalHref: z.string().nullable(),
});

/** View GET /auth/me — user + roles + permission efektif + menus. */
export const meViewSchema = z.object({
  id: z.number().int().positive(),
  username: z.string().min(1),
  fullName: z.string().min(1),
  department: z.string(),
  email: z.string(),
  roles: z.array(sessionUserRoleSchema),
  /** Permission code efektif (`{modul}.{fitur}.{method}`). */
  permissions: z.array(z.string()),
  menus: z.array(menuItemSchema),
});
