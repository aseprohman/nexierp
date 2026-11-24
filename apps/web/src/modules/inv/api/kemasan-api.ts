/**
 * API referensi KEMASAN — lookup barcode kemasan (scanner).
 *
 * Sisa slim dari fitur kemasan yang dipangkas: hanya `lookupKemasan` yang
 * masih dipakai fitur GERAKAN (baris dokumen mutasi via barcode).
 * Util wire satu sumber dari akar modul inv.
 */
import { apiData } from "@/lib/api-client";
import { qs } from "@/modules/inv/api";
import type { KemasanView, ProdukLookupView } from "@nexierp/schemas";

/** Hasil lookup barcode kemasan — komposisi inline kemasan + produk. */
export interface KemasanLookupResult {
  kemasan: KemasanView;
  produk: ProdukLookupView;
  qtyIsi: number;
}

/** GET /inventory/master/kemasan/lookup?barcode= — dipakai scanner (F15). */
export function lookupKemasan(barcode: string) {
  return apiData<KemasanLookupResult>(
    `/inventory/master/kemasan/lookup${qs({ barcode })}`,
  );
}
