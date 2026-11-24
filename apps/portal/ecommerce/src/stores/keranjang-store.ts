/**
 * Store keranjang — mirror EcomKeranjangView dari GET /ecom/keranjang
 * (member JWT ATAU tamu x-device-key — backend yang memutuskan).
 * MUTASI selalu via api keranjang lalu state di-refresh (aksi wiring di
 * hooks/keranjang-hooks.ts); store hanya menyimpan hasil.
 */

import { create } from "zustand";

import { apiGet } from "@/lib/api-client";
import type { EcomKeranjangView } from "@nexierp/schemas";

type Status = "idle" | "memuat" | "siap";

interface KeranjangState {
  keranjang: EcomKeranjangView | null;
  status: Status;
  /** Ambil ulang keranjang dari server (idempoten saat berjalan). */
  refresh: () => Promise<void>;
  setKeranjang: (k: EcomKeranjangView | null) => void;
}

export const useKeranjangStore = create<KeranjangState>((set, get) => ({
  keranjang: null,
  status: "idle",
  refresh: async () => {
    if (get().status === "memuat") return;
    set({ status: "memuat" });
    try {
      const keranjang = await apiGet<EcomKeranjangView>("/ecom/keranjang");
      set({ keranjang, status: "siap" });
    } catch {
      // Keranjang bisa 404 (belum ada) — anggap kosong.
      set({ keranjang: null, status: "siap" });
    }
  },
  setKeranjang: (keranjang) => set({ keranjang, status: "siap" }),
}));

/** Jumlah item (qty total) untuk badge navbar. */
export function jumlahItemKeranjang(k: EcomKeranjangView | null): number {
  if (!k) return 0;
  return k.items.reduce((sum, item) => sum + item.qty, 0);
}
