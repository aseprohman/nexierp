"use client";

/**
 * Hooks referensi PRODUK — lookup ProdukPicker.
 *
 * Sisa slim dari fitur produk yang dipangkas: hanya `useProdukPickerList`
 * yang masih dipakai `components/picker/produk-picker` (fitur gerakan).
 * Key & staleTime PERSIS sebelum pemangkasan.
 */
import { useQuery } from "@tanstack/react-query";
import { fetchProdukLookup } from "@/modules/inv/api/produk-api";

/** Query lookup ProdukPicker — key & staleTime PERSIS sebelum ekstraksi
 *  (dipakai lintas modul via `@/modules/inv/components/picker/produk-picker`). */
export function useProdukPickerList() {
  return useQuery({
    queryKey: ["inv", "produk", "lookup", ""],
    queryFn: () => fetchProdukLookup({ limit: 200 }),
    staleTime: 60_000,
  });
}
