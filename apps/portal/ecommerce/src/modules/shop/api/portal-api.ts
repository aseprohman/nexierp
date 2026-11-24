/**
 * API PORTAL (fitur storefront publik) — SATU-SATUNYA jalur HTTP endpoint
 * publik ECOM untuk fitur portal: kategori, produk, ulasan, banner, flash.
 *
 * - Path & query builder murni diekspor di sini; pemakai server (RSC)
 *   `src/lib/storefront.ts` memakai builder yang SAMA (tanpa duplikasi).
 * - Fetch sisi browser memakai apiGet (api-client: envelope + x-device-key).
 * - Tipe respons HANYA dari @nexierp/schemas/ecom (views.ts) — tanpa mirror.
 */

import { apiGet } from "@/lib/api-client";
import type {
  EcomKategoriView,
  EcomProdukCardView,
  EcomProdukDetailView,
  EcomReviewPublikView,
} from "@nexierp/schemas";

/* ------------------------------ Path builder ------------------------------ */

/** Opsi katalog — mirror kontrak GET /ecom/portal/produk. */
export interface KatalogOpsi {
  page?: number;
  limit?: number;
  q?: string;
  kategori?: string;
  flash?: boolean;
  sort?: "terbaru" | "terlaris" | "harga_asc" | "harga_desc";
}

/** Query string murni dari opsi katalog (dipakai klien & server). */
export function katalogQuery(opsi: KatalogOpsi): string {
  const parts: string[] = [];
  const pasang = (k: string, v: string | number | boolean | undefined) => {
    if (v === undefined || v === "" || v === false) return;
    parts.push(`${k}=${encodeURIComponent(String(v))}`);
  };
  pasang("page", opsi.page);
  pasang("limit", opsi.limit);
  pasang("q", opsi.q);
  pasang("kategori", opsi.kategori);
  pasang("flash", opsi.flash ? 1 : undefined);
  pasang("sort", opsi.sort);
  return parts.length ? `?${parts.join("&")}` : "";
}

export const portalPaths = {
  kategori: () => "/ecom/portal/kategori",
  produk: (opsi: KatalogOpsi) => `/ecom/portal/produk${katalogQuery(opsi)}`,
  produkDetail: (slug: string) =>
    `/ecom/portal/produk/${encodeURIComponent(slug)}`,
  produkUlasan: (slug: string, page = 1) =>
    `/ecom/portal/produk/${encodeURIComponent(slug)}/ulasan?page=${page}&limit=10`,
  banner: () => "/ecom/portal/banner",
  flash: () => "/ecom/portal/flash",
} as const;

/* ------------------------------ Fetch klien ------------------------------- */

export async function portalKategori(): Promise<EcomKategoriView[]> {
  const data = await apiGet<EcomKategoriView[]>(portalPaths.kategori());
  return Array.isArray(data) ? data : [];
}

export async function portalProduk(
  opsi: KatalogOpsi,
): Promise<{ data: EcomProdukCardView[]; total: number; totalPages: number }> {
  const env = await apiGet<EcomProdukCardView[]>(portalPaths.produk(opsi));
  // apiGet sudah membongkar amplop; meta disusun ulang lewat apiRequest bila
  // perlu — di sini cukup data + fallback meta dari panjang array.
  return {
    data: Array.isArray(env) ? env : [],
    total: Array.isArray(env) ? env.length : 0,
    totalPages: 1,
  };
}

export async function portalProdukDetail(
  slug: string,
): Promise<EcomProdukDetailView | null> {
  try {
    return await apiGet<EcomProdukDetailView>(portalPaths.produkDetail(slug));
  } catch {
    return null;
  }
}

export async function portalUlasan(
  slug: string,
  page = 1,
): Promise<{ data: EcomReviewPublikView[]; total: number }> {
  const data = await apiGet<EcomReviewPublikView[]>(
    portalPaths.produkUlasan(slug, page),
  );
  return { data: Array.isArray(data) ? data : [], total: Array.isArray(data) ? data.length : 0 };
}
