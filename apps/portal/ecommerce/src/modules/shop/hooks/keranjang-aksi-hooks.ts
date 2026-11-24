/**
 * Hook AKSI keranjang — wiring mutasi + toast + refresh store lahir di sini
 * (tidak pernah inline di komponen). Input divalidasi dengan schema zod
 * satu sumber (ecomKeranjangItemTambahSchema / ecomKeranjangKuponSchema).
 */

"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { pesanErrorShop, perluLogin } from "@/modules/shop/errors/shop-errors";
import {
  keranjangHapusItem,
  keranjangKosongkan,
  keranjangLepasKupon,
  keranjangPasangKupon,
  keranjangTambahItem,
  keranjangUbahQty,
} from "@/modules/shop/api/keranjang-api";
import { useKeranjangStore } from "@/stores/keranjang-store";
import {
  ecomKeranjangItemTambahSchema,
  ecomKeranjangKuponSchema,
} from "@nexierp/schemas";

/** Semua aksi keranjang dalam satu pintu — komponen memanggil aksi.xxx. */
export function useKeranjangAksi() {
  const router = useRouter();
  const refresh = useKeranjangStore((s) => s.refresh);
  /** Identitas proses aktif: "item:<id>" / "kupon" / slug saat tambah. */
  const [slugProses, setSlugProses] = useState<string | null>(null);

  const tambah = useCallback(
    async (input: { slug: string; qty: number; varianLabel?: string | null }) => {
      const parsed = ecomKeranjangItemTambahSchema.safeParse(input);
      if (!parsed.success) {
        toast.error(parsed.error.issues[0]?.message ?? "Input keranjang tidak sah.");
        return false;
      }
      setSlugProses(input.slug);
      try {
        await keranjangTambahItem(parsed.data);
        await refresh();
        toast.success("Masuk keranjang", {
          description: input.varianLabel ? `Varian: ${input.varianLabel}` : undefined,
        });
        return true;
      } catch (err) {
        if (perluLogin(err)) {
          toast.error("Sesi berakhir — silakan masuk kembali.");
          router.push("/masuk");
        } else {
          toast.error(pesanErrorShop(err, "Gagal menambah ke keranjang."));
        }
        return false;
      } finally {
        setSlugProses(null);
      }
    },
    [refresh, router],
  );

  const ubahQty = useCallback(
    async (id: number, qty: number) => {
      setSlugProses(`item:${id}`);
      try {
        await keranjangUbahQty(id, qty);
        await refresh();
        return true;
      } catch (err) {
        toast.error(pesanErrorShop(err, "Gagal mengubah jumlah."));
        await refresh();
        return false;
      } finally {
        setSlugProses(null);
      }
    },
    [refresh],
  );

  const hapus = useCallback(
    async (id: number) => {
      setSlugProses(`item:${id}`);
      try {
        await keranjangHapusItem(id);
        await refresh();
        toast.success("Item dihapus dari keranjang.");
        return true;
      } catch (err) {
        toast.error(pesanErrorShop(err, "Gagal menghapus item."));
        return false;
      } finally {
        setSlugProses(null);
      }
    },
    [refresh],
  );

  const kosongkan = useCallback(async () => {
    setSlugProses("kosongkan");
    try {
      await keranjangKosongkan();
      await refresh();
      toast.success("Keranjang dikosongkan.");
      return true;
    } catch (err) {
      toast.error(pesanErrorShop(err, "Gagal mengosongkan keranjang."));
      return false;
    } finally {
      setSlugProses(null);
    }
  }, [refresh]);

  const pasangKupon = useCallback(
    async (kode: string) => {
      const parsed = ecomKeranjangKuponSchema.safeParse({ kode });
      if (!parsed.success) {
        toast.error(parsed.error.issues[0]?.message ?? "Kode kupon tidak sah.");
        return false;
      }
      setSlugProses("kupon");
      try {
        await keranjangPasangKupon(parsed.data.kode);
        await refresh();
        toast.success(`Kupon ${kode.toUpperCase()} terpasang.`);
        return true;
      } catch (err) {
        toast.error(pesanErrorShop(err, "Kupon tidak dapat dipasang."));
        return false;
      } finally {
        setSlugProses(null);
      }
    },
    [refresh],
  );

  const lepasKupon = useCallback(async () => {
    setSlugProses("kupon");
    try {
      await keranjangLepasKupon();
      await refresh();
      toast.success("Kupon dilepas.");
      return true;
    } catch (err) {
      toast.error(pesanErrorShop(err, "Gagal melepas kupon."));
      return false;
    } finally {
      setSlugProses(null);
    }
  }, [refresh]);

  return { tambah, ubahQty, hapus, kosongkan, pasangKupon, lepasKupon, slugProses };
}
