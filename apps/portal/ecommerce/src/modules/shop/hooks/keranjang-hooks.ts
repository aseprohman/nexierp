/**
 * Hooks DATA fitur keranjang — hydrate store dari GET /ecom/keranjang.
 * Aksi mutasi ada di keranjang-aksi-hooks.ts (pemisahan kind hooks).
 */

"use client";

import { useEffect } from "react";

import { useKeranjangStore, jumlahItemKeranjang } from "@/stores/keranjang-store";

/** Mirror keranjang + jumlah item badge. Hidup di mana pun navbar ada. */
export function useKeranjang() {
  const keranjang = useKeranjangStore((s) => s.keranjang);
  const status = useKeranjangStore((s) => s.status);
  const refresh = useKeranjangStore((s) => s.refresh);
  const sudahSiap = status === "siap";

  useEffect(() => {
    if (!sudahSiap) void refresh();
  }, [sudahSiap, refresh]);

  return {
    keranjang,
    item: keranjang?.items ?? [],
    subtotal: keranjang?.subtotal ?? 0,
    diskonKupon: keranjang?.diskonKupon ?? 0,
    kuponKode: keranjang?.kuponKode ?? null,
    nilaiBayar: keranjang?.nilaiBayar ?? 0,
    jumlahItem: jumlahItemKeranjang(keranjang),
    status,
    refresh,
  };
}
