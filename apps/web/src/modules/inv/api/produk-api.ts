/**
 * API referensi PRODUK — lookup ringkas picker (M36).
 *
 * Sisa slim dari fitur produk yang dipangkas: hanya `fetchProdukLookup`
 * yang masih dipakai fitur GERAKAN (picker produk di baris dokumen mutasi)
 * & `components/picker/produk-picker`. Util wire satu sumber dari akar
 * modul inv.
 */
import { apiData } from "@/lib/api-client";
import { qs } from "@/modules/inv/api";
import type { ProdukLookupView } from "@nexierp/schemas";

/** Lookup ringkas picker — `?search=&barcode=` (M36, dipakai lintas modul). */
export function fetchProdukLookup(params: {
  search?: string;
  barcode?: string;
  limit?: number;
}) {
  return apiData<ProdukLookupView[]>(
    `/inventory/master/produk/lookup${qs({
      search: params.search,
      barcode: params.barcode,
      limit: params.limit ?? 50,
    })}`,
  );
}
