/**
 * Store wishlist — daftar SLUG produk dari GET /ecom/wishlist (tamu via
 * x-device-key, member via JWT). Toggle mutasi via api (hooks/wishlist-hooks).
 */

import { create } from "zustand";

import { apiGet } from "@/lib/api-client";
import type { EcomWishlistView } from "@nexierp/schemas";

type Status = "idle" | "memuat" | "siap";

interface WishlistState {
  slugs: string[];
  status: Status;
  /** Ambil ulang wishlist dari server. */
  refresh: () => Promise<void>;
  /** Set hasil fetch penuh (dipakai hooks). */
  setSlugs: (slugs: string[]) => void;
  /** Flip satu slug lokal (optimistic — sumber tetap refresh server). */
  toggleLokal: (slug: string) => boolean;
}

export const useWishlistStore = create<WishlistState>((set, get) => ({
  slugs: [],
  status: "idle",
  refresh: async () => {
    if (get().status === "memuat") return;
    set({ status: "memuat" });
    try {
      const rows = await apiGet<EcomWishlistView[]>("/ecom/wishlist");
      set({ slugs: rows.map((r) => r.produk.slug), status: "siap" });
    } catch {
      set({ status: "siap" });
    }
  },
  setSlugs: (slugs) => set({ slugs, status: "siap" }),
  toggleLokal: (slug) => {
    const ada = get().slugs.includes(slug);
    set({
      slugs: ada ? get().slugs.filter((s) => s !== slug) : [...get().slugs, slug],
    });
    return !ada;
  },
}));
