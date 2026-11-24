/**
 * API MEMBER (fitur profil, alamat, poin, wishlist) — SATU-SATUNYA jalur
 * HTTP area member ECOM selain auth (auth = lib/auth-client.ts, core).
 * Tipe dari @nexierp/schemas/ecom; bentuk input mengikuti schema zod
 * (ecomMemberProfilSchema, ecomAlamatSchema, ecomAlamatUpdateSchema,
 * ecomWishlistToggleSchema).
 */

import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api-client";
import type {
  EcomAlamatView,
  EcomLedgerPoinView,
  EcomMemberMeView,
  EcomWishlistView,
} from "@nexierp/schemas";

export const memberPaths = {
  me: () => "/ecom/me",
  profil: () => "/ecom/me/profil",
  alamat: () => "/ecom/alamat",
  alamatSatu: (id: number) => `/ecom/alamat/${id}`,
  poin: (page: number) => `/ecom/poin?page=${page}&limit=20`,
  wishlist: () => "/ecom/wishlist",
  wishlistKlaim: () => "/ecom/wishlist/klaim",
} as const;

/* --------------------------------- Me ------------------------------------- */

export async function memberUbahProfil(input: {
  version: number;
  nama: string;
  telepon?: string | null;
}): Promise<EcomMemberMeView> {
  return apiPatch<EcomMemberMeView>(memberPaths.profil(), {
    version: input.version,
    nama: input.nama,
    ...(input.telepon ? { telepon: input.telepon } : {}),
  });
}

/* -------------------------------- Alamat ---------------------------------- */

export async function alamatList(): Promise<EcomAlamatView[]> {
  const data = await apiGet<EcomAlamatView[]>(memberPaths.alamat());
  return Array.isArray(data) ? data : [];
}

/** Tambah alamat — input ecomAlamatSchema. */
export async function alamatBuat(input: {
  penerima: string;
  telepon: string;
  label?: string | null;
  idCoreProvinsi: number;
  idCoreKota: number;
  idCoreKecamatan: number;
  idCoreKelurahan: number;
  kodePos?: string | null;
  alamatLengkap: string;
  tandaUtama: boolean;
}): Promise<EcomAlamatView> {
  return apiPost<EcomAlamatView>(memberPaths.alamat(), {
    ...input,
    label: input.label || undefined,
    kodePos: input.kodePos || undefined,
  });
}

/** Ubah alamat — input ecomAlamatUpdateSchema (partial + version). */
export async function alamatUbah(
  id: number,
  input: Record<string, unknown> & { version: number },
): Promise<EcomAlamatView> {
  return apiPatch<EcomAlamatView>(memberPaths.alamatSatu(id), input);
}

export async function alamatHapus(id: number): Promise<void> {
  await apiDelete(memberPaths.alamatSatu(id));
}

/* --------------------------------- Poin ----------------------------------- */

export async function poinList(
  page = 1,
): Promise<{ data: EcomLedgerPoinView[]; total: number }> {
  const data = await apiGet<EcomLedgerPoinView[]>(memberPaths.poin(page));
  const arr = Array.isArray(data) ? data : [];
  return { data: arr, total: arr.length };
}

/* ------------------------------- Wishlist --------------------------------- */

export async function wishlistList(): Promise<EcomWishlistView[]> {
  const data = await apiGet<EcomWishlistView[]>(memberPaths.wishlist());
  return Array.isArray(data) ? data : [];
}

/** Toggle wishlist — input ecomWishlistToggleSchema {slug}. */
export async function wishlistToggle(slug: string): Promise<void> {
  await apiPost(memberPaths.wishlist(), { slug });
}

/** Klaim wishlist sesi tamu → member (dipanggil setelah login). */
export async function wishlistKlaim(): Promise<void> {
  try {
    await apiPost(memberPaths.wishlistKlaim());
  } catch {
    // Klaim best-effort — tanpa wishlist tamu dianggap sukses.
  }
}
