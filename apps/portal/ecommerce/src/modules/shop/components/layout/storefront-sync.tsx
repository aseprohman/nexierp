"use client";

/**
 * Sinkronisasi store storefront (client) — hydrate auth + keranjang +
 * wishlist sekali di mount (navbar & halaman memakai store). TANPA UI.
 * Request tamu membawa x-device-key otomatis (api-client).
 */

import { useAuthStore } from "@/stores/auth-store";
import { useKeranjangStore } from "@/stores/keranjang-store";
import { useWishlistStore } from "@/stores/wishlist-store";
import { useEffect } from "react";

export function StorefrontSync() {
  const authStatus = useAuthStore((s) => s.status);
  const keranjangStatus = useKeranjangStore((s) => s.status);
  const wishlistStatus = useWishlistStore((s) => s.status);

  useEffect(() => {
    if (authStatus === "idle") void useAuthStore.getState().hydrate();
    if (keranjangStatus === "idle") void useKeranjangStore.getState().refresh();
    if (wishlistStatus === "idle") void useWishlistStore.getState().refresh();
  }, [authStatus, keranjangStatus, wishlistStatus]);

  return null;
}
