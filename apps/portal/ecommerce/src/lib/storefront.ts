/**
 * Fetch STOREFRONT sisi server (RSC) — beranda, katalog, detail produk.
 * Endpoint PUBLIK portal ECOM (tanpa login). API belum jalan saat build
 * TIDAK masalah: setiap fungsi tidak pernah melempar → data kosong, section
 * disembunyikan (tanpa data palsu).
 *
 * Path builder SATU sumber di modules/shop/api/portal-api.ts (dipakai klien
 * & server — tanpa duplikasi kontrak). Halaman pemakai dirender dinamis
 * (`force-dynamic`) — TANPA generateStaticParams yang memanggil API.
 */

import { API_URL } from "@/lib/api-client";
import { portalPaths } from "@/modules/shop/api/portal-api";
import type {
  EcomBannerPublikView,
  EcomFlashPublikView,
  EcomKategoriView,
  EcomPesananWebView,
  EcomProdukCardView,
  EcomProdukDetailView,
  EcomReviewPublikView,
} from "@nexierp/schemas";

export interface Halaman<T> {
  data: T[];
  total: number;
  totalPages: number;
  page: number;
}

/** Fetch GET paged ke API (server) — tidak pernah melempar. */
async function ambilPaged<T>(path: string): Promise<Halaman<T>> {
  const res = await fetch(`${API_URL}/api${path}`, {
    cache: "no-store",
    headers: { accept: "application/json" },
  }).catch(() => null);
  if (!res || !res.ok) return { data: [], total: 0, totalPages: 0, page: 1 };
  const body = (await res.json().catch(() => null)) as
    | { data?: T[]; meta?: { page: number; total: number; totalPages: number } }
    | null;
  return {
    data: Array.isArray(body?.data) ? body!.data : [],
    total: body?.meta?.total ?? 0,
    totalPages: body?.meta?.totalPages ?? 1,
    page: body?.meta?.page ?? 1,
  };
}

/** Fetch GET sederhana (server) — tidak pernah melempar. */
async function ambilList<T>(path: string): Promise<T[]> {
  const res = await fetch(`${API_URL}/api${path}`, {
    cache: "no-store",
    headers: { accept: "application/json" },
  }).catch(() => null);
  if (!res || !res.ok) return [];
  const body = (await res.json().catch(() => null)) as
    | { data?: T[] }
    | T[]
    | null;
  if (Array.isArray(body)) return body;
  return Array.isArray(body?.data) ? body!.data : [];
}

/* ------------------------------- Kategori -------------------------------- */

export async function ambilKategori(): Promise<EcomKategoriView[]> {
  return ambilList<EcomKategoriView>(portalPaths.kategori());
}

/* -------------------------------- Produk --------------------------------- */

export async function ambilProdukKatalog(
  opsi: Parameters<typeof portalPaths.produk>[0],
): Promise<Halaman<EcomProdukCardView>> {
  return ambilPaged<EcomProdukCardView>(portalPaths.produk(opsi));
}

export async function ambilProdukTerlaris(
  limit = 12,
): Promise<EcomProdukCardView[]> {
  const hal = await ambilPaged<EcomProdukCardView>(
    portalPaths.produk({ limit, sort: "terlaris" }),
  );
  return hal.data;
}

export async function ambilProdukDetail(
  slug: string,
): Promise<EcomProdukDetailView | null> {
  const res = await fetch(
    `${API_URL}/api${portalPaths.produkDetail(slug)}`,
    { cache: "no-store", headers: { accept: "application/json" } },
  ).catch(() => null);
  if (!res || !res.ok) return null;
  const body = (await res.json().catch(() => null)) as
    | { data?: EcomProdukDetailView }
    | null;
  return body?.data ?? null;
}

export async function ambilUlasanProduk(
  slug: string,
  page = 1,
): Promise<Halaman<EcomReviewPublikView>> {
  return ambilPaged<EcomReviewPublikView>(portalPaths.produkUlasan(slug, page));
}

export async function ambilProdukTerkait(
  kategoriSlug: string | null,
  kecualiSlug: string,
): Promise<EcomProdukCardView[]> {
  if (!kategoriSlug) return [];
  const hal = await ambilPaged<EcomProdukCardView>(
    portalPaths.produk({ kategori: kategoriSlug, limit: 8 }),
  );
  return hal.data.filter((p) => p.slug !== kecualiSlug).slice(0, 4);
}

/* ------------------------------ Banner & flash --------------------------- */

export async function ambilBanner(posisi: "HERO" | "STRIP"): Promise<EcomBannerPublikView[]> {
  const semua = await ambilList<EcomBannerPublikView>(portalPaths.banner());
  return semua
    .filter((b) => b.posisi === posisi)
    .sort((a, b) => a.urutan - b.urutan);
}

export async function ambilFlashBerjalan(): Promise<EcomFlashPublikView | null> {
  const daftar = await ambilList<EcomFlashPublikView>(portalPaths.flash());
  const kini = Date.now();
  return (
    daftar.find((f) => {
      const mulai = new Date(f.periodeMulai).getTime();
      const akhir = new Date(f.periodeBerakhir).getTime();
      return mulai <= kini && kini <= akhir;
    }) ??
    daftar[0] ??
    null
  );
}

/* --------------------------- Pesanan (server RSC) ------------------------- */
/* Detail pesanan & riwayat untuk halaman pembayaran/pesanan: sesi member
   diteruskan via cookie (credentials include). 401 → null; halaman member
   memakai fallback client hooks. */

export async function ambilPesananServer(
  nomor: string,
): Promise<EcomPesananWebView | null> {
  const res = await fetch(
    `${API_URL}/api/ecom/pesanan/${encodeURIComponent(nomor)}`,
    { cache: "no-store", credentials: "include" },
  ).catch(() => null);
  if (!res || !res.ok) return null;
  const body = (await res.json().catch(() => null)) as
    | { data?: EcomPesananWebView }
    | null;
  return body?.data ?? null;
}
