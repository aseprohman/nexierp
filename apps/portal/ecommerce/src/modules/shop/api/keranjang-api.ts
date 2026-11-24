/**
 * API KERANJANG (fitur keranjang) — SATU-SATUNYA jalur HTTP keranjang ECOM.
 * Member via JWT cookie, tamu via x-device-key (dipasang api-client).
 * Tipe dari @nexierp/schemas/ecom; input divalidasi zod di hooks (schema
 * ecomKeranjangItemTambahSchema, ecomKeranjangKuponSchema).
 */

import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api-client";
import type { EcomKeranjangView } from "@nexierp/schemas";

export const keranjangPaths = {
  root: () => "/ecom/keranjang",
  item: (id: number) => `/ecom/keranjang/item/${id}`,
  kupon: () => "/ecom/keranjang/kupon",
  klaim: () => "/ecom/keranjang/klaim",
} as const;

export async function keranjangAmbil(): Promise<EcomKeranjangView | null> {
  try {
    return await apiGet<EcomKeranjangView>(keranjangPaths.root());
  } catch {
    return null;
  }
}

/** Tambah item — input bentuk ecomKeranjangItemTambahSchema. */
export async function keranjangTambahItem(input: {
  slug: string;
  qty: number;
  varianLabel?: string | null;
}): Promise<EcomKeranjangView> {
  return apiPost<EcomKeranjangView>(`${keranjangPaths.root()}/item`, {
    slug: input.slug,
    qty: input.qty,
    ...(input.varianLabel ? { varianLabel: input.varianLabel } : {}),
  });
}

/** Ubah qty item (0 = hapus menurut kontrak PATCH). */
export async function keranjangUbahQty(
  id: number,
  qty: number,
): Promise<EcomKeranjangView> {
  return apiPatch<EcomKeranjangView>(keranjangPaths.item(id), { qty });
}

export async function keranjangHapusItem(id: number): Promise<EcomKeranjangView> {
  return apiDelete<EcomKeranjangView>(keranjangPaths.item(id));
}

export async function keranjangKosongkan(): Promise<void> {
  await apiDelete(keranjangPaths.root());
}

/** Pasang kupon — input bentuk ecomKeranjangKuponSchema. */
export async function keranjangPasangKupon(kode: string): Promise<EcomKeranjangView> {
  return apiPut<EcomKeranjangView>(keranjangPaths.kupon(), { kode });
}

export async function keranjangLepasKupon(): Promise<EcomKeranjangView> {
  return apiDelete<EcomKeranjangView>(keranjangPaths.kupon());
}

/** Klaim keranjang sesi tamu → keranjang member (dipanggil setelah login). */
export async function keranjangKlaim(): Promise<void> {
  try {
    await apiPost(keranjangPaths.klaim());
  } catch {
    // Klaim best-effort — tanpa keranjang tamu dianggap sukses.
  }
}
