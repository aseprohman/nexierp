/**
 * Store auth member — identitas ECOM dari GET /ecom/me (auto-provision).
 *
 * ISOLASI SESI (2026-11-19): store ini ruang `ecom-portal-auth` — TERPISAH
 * dari `nexierp-web-auth` milik backoffice apps/web. Sumber sesi = cookie
 * ruang portal (`ecom_at`/`ecom_rt`, lihat core/auth/shared/cookies.ts di
 * API) — cookie backoffice tidak pernah dikenali di portal dan sebaliknya.
 * TANPA persist: sumber kebenaran = cookie sesi core; store hanya mirror
 * untuk UI (navbar, guard member). `hydrate` dipanggil sekali per mount
 * root (ProviderPortal).
 */
export const AUTH_STORE_KEY = "ecom-portal-auth";

import { create } from "zustand";

import { ambilMemberMe } from "@/lib/auth-client";
import type { EcomMemberMeView } from "@nexierp/schemas";

type Status = "idle" | "memuat" | "siap";

interface AuthState {
  member: EcomMemberMeView | null;
  status: Status;
  /** Ambil GET /ecom/me sekali (idempoten saat berjalan). */
  hydrate: () => Promise<void>;
  setMember: (member: EcomMemberMeView | null) => void;
  clear: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  member: null,
  status: "idle",
  hydrate: async () => {
    if (get().status === "memuat") return;
    set({ status: "memuat" });
    try {
      const member = await ambilMemberMe();
      set({ member, status: "siap" });
    } catch {
      // Jaringan gagal — jangan anggap logout; tandai siap dengan member lama.
      set({ status: "siap" });
    }
  },
  setMember: (member) => set({ member, status: "siap" }),
  clear: () => set({ member: null, status: "siap" }),
}));
