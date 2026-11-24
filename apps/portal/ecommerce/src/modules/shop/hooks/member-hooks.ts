/**
 * Hooks DATA fitur member — me (auth store), alamat, poin, wishlist.
 * Aksi mutasi di member-aksi-hooks.ts. Fetch di effect memakai promise-chain
 * (setState HANYA dalam callback async — tanpa setState sinkron di effect).
 */

"use client";

import { useCallback, useEffect, useState } from "react";

import { alamatList, poinList, wishlistList } from "@/modules/shop/api/member-api";
import { useAuthStore } from "@/stores/auth-store";
import { useWishlistStore } from "@/stores/wishlist-store";
import type { EcomAlamatView, EcomLedgerPoinView, EcomWishlistView } from "@nexierp/schemas";

/** Identitas member aktif — mirror auth store. */
export function useMember() {
  const member = useAuthStore((s) => s.member);
  const status = useAuthStore((s) => s.status);
  const hydrate = useAuthStore((s) => s.hydrate);
  const sudahSiap = status === "siap";

  useEffect(() => {
    if (!sudahSiap) void hydrate();
  }, [sudahSiap, hydrate]);

  return { member, status };
}

/** Daftar alamat tersimpan member. */
export function useAlamat() {
  const [data, setData] = useState<EcomAlamatView[]>([]);
  const [status, setStatus] = useState<"idle" | "memuat" | "siap">("memuat");

  useEffect(() => {
    let hidup = true;
    alamatList()
      .then((rows) => {
        if (hidup) setData(rows);
      })
      .catch(() => undefined)
      .finally(() => {
        if (hidup) setStatus("siap");
      });
    return () => {
      hidup = false;
    };
  }, []);

  /** Muat ulang manual (dipanggil dari handler setelah CRUD). */
  const muat = useCallback(async () => {
    setStatus("memuat");
    try {
      setData(await alamatList());
    } catch {
      // 401 ditangani guard layout; di sini diam → daftar kosong.
    }
    setStatus("siap");
  }, []);

  return { alamat: data, status, muat };
}

/** Ledger poin member (paged ringkas). */
export function usePoin(page = 1) {
  const [data, setData] = useState<EcomLedgerPoinView[]>([]);
  const [status, setStatus] = useState<"idle" | "memuat" | "siap">("memuat");

  useEffect(() => {
    let hidup = true;
    poinList(page)
      .then((res) => {
        if (hidup) setData(res.data);
      })
      .catch(() => undefined)
      .finally(() => {
        if (hidup) setStatus("siap");
      });
    return () => {
      hidup = false;
    };
  }, [page]);

  return { ledger: data, status };
}

/** Wishlist lengkap (kartu produk) + slugs store utk badge/hati. */
export function useWishlistList() {
  const [data, setData] = useState<EcomWishlistView[]>([]);
  const [status, setStatus] = useState<"idle" | "memuat" | "siap">("memuat");
  const setSlugs = useWishlistStore((s) => s.setSlugs);

  useEffect(() => {
    let hidup = true;
    wishlistList()
      .then((rows) => {
        if (!hidup) return;
        setData(rows);
        setSlugs(rows.map((r) => r.produk.slug));
      })
      .catch(() => undefined)
      .finally(() => {
        if (hidup) setStatus("siap");
      });
    return () => {
      hidup = false;
    };
  }, [setSlugs]);

  /** Muat ulang manual (dipanggil dari handler). */
  const muat = useCallback(async () => {
    setStatus("memuat");
    try {
      const rows = await wishlistList();
      setData(rows);
      setSlugs(rows.map((r) => r.produk.slug));
    } catch {
      // diam — guard 401 di layout member.
    }
    setStatus("siap");
  }, [setSlugs]);

  return { wishlist: data, status, muat };
}
