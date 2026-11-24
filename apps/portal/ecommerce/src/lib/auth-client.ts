/**
 * AUTH member portal — sesi = auth CORE (cookie httpOnly), identitas ECOM =
 * auto-provision via GET /ecom/me.
 *
 * Alur final keputusan kontrak (ddl/81 — aktivasi email):
 *  - Login  : POST /auth/login CORE `{username, password, deviceKey?}`
 *             (loginSchema core/auth.ts — member memakai EMAIL sebagai
 *             username). Berhasil → cookie sesi core terpasang. Akun belum
 *             aktivasi → 401 dengan pesan arahan tautan email.
 *  - Daftar : POST /auth/register CORE — bentuk payload mengikuti schema
 *             registrasi member domain ECOM (`ecomMemberDaftarSchema`:
 *             email, nama, telepon?, sandi). Sukses → akun NONAKTIF +
 *             tautan aktivasi dikirim ke email; TANPA auto-login (respons
 *             `{email, status: "MENUNGGU_AKTIVASI"}`).
 *  - Aktivasi: POST /auth/aktivasi `{token}` — token mentah dari tautan
 *             email; sukses → akun AKTIF, lanjut masuk manual.
 *  - Kirim ulang: POST /auth/aktivasi/kirim-ulang `{email}` — selalu ok
 *             (anti-enumerasi); token lama yang belum terpakai dicabut.
 *  - Lupa   : POST /auth/forgot-password `{email}` (bentuk
 *             ecomMemberLupaSandiSchema).
 *  - Reset  : POST /auth/reset-password `{token, sandiBaru}` (bentuk
 *             ecomMemberResetSandiSchema).
 *  - Keluar : POST /auth/logout CORE (cookie dihapus server).
 */

import { apiGet, apiPost, ApiError } from "@/lib/api-client";
import { getDeviceKey } from "@/lib/device";
import type { EcomMemberMeView } from "@nexierp/schemas";

/** Bentuk payload login core (packages/schemas/src/core/auth.ts loginSchema). */
export interface MasukPayload {
  username: string;
  password: string;
}

/** Bentuk payload daftar — ecomMemberDaftarSchema (@nexierp/schemas/ecom). */
export interface DaftarPayload {
  email: string;
  nama: string;
  telepon?: string | null;
  sandi: string;
}

/** Respons POST /auth/register — akun menunggu aktivasi email (ddl/81). */
export interface DaftarResult {
  email: string;
  status: "MENUNGGU_AKTIVASI";
}

/** POST /auth/login — cookie sesi core terpasang saat sukses. */
export async function authMasuk(payload: MasukPayload): Promise<void> {
  const deviceKey = await getDeviceKey();
  await apiPost("/auth/login", {
    username: payload.username,
    password: payload.password,
    deviceKey: deviceKey || undefined,
  });
}

/** POST /auth/register — daftar member; akun NONAKTIF + email aktivasi. */
export async function authDaftar(payload: DaftarPayload): Promise<DaftarResult> {
  return apiPost<DaftarResult>("/auth/register", {
    email: payload.email,
    nama: payload.nama,
    telepon: payload.telepon ?? undefined,
    sandi: payload.sandi,
  });
}

/** POST /auth/aktivasi — aktifkan akun via token tautan email (one-time). */
export async function authAktivasi(token: string): Promise<void> {
  await apiPost("/auth/aktivasi", { token });
}

/** POST /auth/aktivasi/kirim-ulang — tautan baru; selalu ok (anti-enumerasi). */
export async function authKirimUlangAktivasi(email: string): Promise<void> {
  await apiPost("/auth/aktivasi/kirim-ulang", { email });
}

/** POST /auth/logout — hapus cookie sesi core. */
export async function authKeluar(): Promise<void> {
  try {
    await apiPost("/auth/logout");
  } catch {
    // Logout tetap dianggap sukses di UI walau endpoint gagal — state klien
    // dibersihkan pemanggil.
  }
}

/** GET /ecom/me — null bila 401/404 (belum member / belum login). */
export async function ambilMemberMe(): Promise<EcomMemberMeView | null> {
  try {
    return await apiGet<EcomMemberMeView>("/ecom/me");
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
      return null;
    }
    throw err;
  }
}
