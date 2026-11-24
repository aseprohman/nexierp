"use client";

import { create } from "zustand";

interface UiState {
  /** Query pencarian barang yang dibagikan antar halaman (header ↔ master barang). */
  itemsSearch: string;
  setItemsSearch: (q: string) => void;
}

export const useUiStore = create<UiState>()((set) => ({
  itemsSearch: "",
  setItemsSearch: (q) => set({ itemsSearch: q }),
}));
