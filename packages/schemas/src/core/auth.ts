// Autentikasi CORE — login, pasangan token JWT, view sesi terpasang & konteks /auth/me.

import { z } from "zod";
import { isoDateTimeSchema } from "./common";

/** Login — username min 3 (natural key core_users.username), password min 1. */
export const loginSchema = z.object({
  username: z.string().min(3, "Username minimal 3 karakter"),
  password: z.string().min(1, "Password wajib diisi"),
  /** Identitas perangkat browser — sesi diikat per perangkat (R8, core_sessions.device_key). */
  deviceKey: z.string().min(8).optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

/**
 * Registrasi member portal (D-16 — akun = core_users 1:1 ecom_member):
 * username diambil dari email (lowercase, natural key core_users.username),
 * role `ecom_member` ditugaskan otomatis oleh server. Sandi di-hash argon2
 * server-side; sesi + cookie langsung terbentuk (auto-login).
 */
export const registerSchema = z.object({
  email: z.string().trim().email("Email tidak valid").max(150),
  nama: z.string().trim().min(1, "Nama wajib diisi").max(100),
  /** Telepon member — diisi lewat profil ECOM (`PATCH /ecom/me/profil`). */
  telepon: z.string().trim().max(50).optional(),
  sandi: z.string().min(8, "Sandi minimal 8 karakter").max(72),
});
export type RegisterInput = z.infer<typeof registerSchema>;

/** User ringkas di dalam sesi (tanpa field keamanan). */
export const sessionUserSchema = z.object({
  id: z.number().int().positive(),
  username: z.string().min(1),
  name: z.string().min(1),
});

/** Menu ringkas untuk renderer nav hasil core_roles_menus (tanpa parent & audit). */
export const sessionMenuSchema = z.object({
  id: z.number().int().positive(),
  text: z.string().min(1),
  /** Path tujuan — null untuk grup/heading atau link eksternal. */
  urlPath: z.string().nullable(),
  order: z.number().int().nullable(),
  icon: z.string().nullable(),
  externalHref: z.string().nullable(),
});
export type SessionMenu = z.infer<typeof sessionMenuSchema>;

/**
 * Konteks identitas /auth/me — user + semua role (multi-role), union kode
 * permission semua role + override per-user yang belum kedaluwarsa, dan menu
 * hasil core_roles_menus milik role-nya (keputusan D3 audit RBAC v2).
 */
export const meSchema = z.object({
  user: sessionUserSchema,
  /** Semua role dipegang user (multi-role, urutan tidak bermakna). */
  roles: z.array(
    z.object({ code: z.string().min(1), role: z.string().min(1) }),
  ),
  /** Union permission code string ("{modul}.{fitur}.{method}"). */
  permissions: z.array(z.string()),
  /** Menu data-driven per role (flat, punya `order`+`urlPath` untuk disusun tree di klien). */
  menus: z.array(sessionMenuSchema),
});
export type Me = z.infer<typeof meSchema>;

/** View sesi aktif: konteks /auth/me + bookkeeping sesi per perangkat. */
export const sessionViewSchema = z.object({
  sessionId: z.number().int().positive(),
  user: sessionUserSchema,
  /** Role dipegang user (multi-role). */
  roles: z
    .array(z.object({ code: z.string().min(1), role: z.string().min(1) }))
    .min(1),
  /** Union permission code string semua role + override per-user yang belum kedaluwarsa. */
  permissions: z.array(z.string()),
  /** Menu data-driven per role (core_roles_menus). */
  menus: z.array(sessionMenuSchema),
  mustChangePassword: z.boolean(),
  loginAt: isoDateTimeSchema,
  expiresAt: isoDateTimeSchema,
});
export type SessionView = z.infer<typeof sessionViewSchema>;

/** Pasangan token JWT — access pendek, refresh panjang. */
export const tokenPairSchema = z.object({
  accessToken: z.string().min(10),
  refreshToken: z.string().min(10),
  /** Kedaluwarsa access token (detik) — opsional, bila backend mengumumkan. */
  expiresIn: z.number().int().positive().optional(),
});
export type TokenPair = z.infer<typeof tokenPairSchema>;

/** Refresh token — tukar pasangan token baru. */
export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(10),
});

/** Ganti password wajib saat login pertama / setelah reset (must_change_password). */
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8, "Password baru minimal 8 karakter"),
    confirmPassword: z.string().min(1),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: "Konfirmasi password tidak sama",
    path: ["confirmPassword"],
  });
