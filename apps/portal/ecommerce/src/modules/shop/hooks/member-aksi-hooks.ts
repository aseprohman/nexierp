/**
 * Hook AKSI member — profil, alamat (CRUD), wishlist toggle. Wiring toast +
 * pemetaan error di sini; komponen UI murni memanggil aksi.
 */

"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import {
  alamatBuat,
  alamatHapus,
  alamatUbah,
  memberUbahProfil,
  wishlistToggle,
} from "@/modules/shop/api/member-api";
import { pesanErrorShop, perluLogin } from "@/modules/shop/errors/shop-errors";
import { useAuthStore } from "@/stores/auth-store";
import { useWishlistStore } from "@/stores/wishlist-store";
import {
  ecomAlamatSchema,
  ecomMemberProfilSchema,
  ecomWishlistToggleSchema,
} from "@nexierp/schemas";

/** Profil member. */
export function useProfilAksi() {
  const setMember = useAuthStore((s) => s.setMember);
  const [sedangSimpan, setSedangSimpan] = useState(false);

  const simpan = useCallback(
    async (input: { version: number; nama: string; telepon?: string | null }) => {
      const parsed = ecomMemberProfilSchema.safeParse(input);
      if (!parsed.success) {
        toast.error(parsed.error.issues[0]?.message ?? "Profil tidak sah.");
        return false;
      }
      setSedangSimpan(true);
      try {
        const member = await memberUbahProfil(parsed.data);
        setMember(member);
        toast.success("Profil tersimpan.");
        return true;
      } catch (err) {
        if (perluLogin(err)) {
          toast.error("Sesi berakhir — silakan masuk kembali.");
        } else {
          toast.error(pesanErrorShop(err, "Gagal menyimpan profil."));
        }
        return false;
      } finally {
        setSedangSimpan(false);
      }
    },
    [setMember],
  );

  return { simpan, sedangSimpan };
}

/** CRUD alamat. */
export function useAlamatAksi() {
  const router = useRouter();
  const [sedangSimpan, setSedangSimpan] = useState(false);

  const buat = useCallback(
    async (input: Parameters<typeof alamatBuat>[0]): Promise<boolean> => {
      const parsed = ecomAlamatSchema.safeParse(input);
      if (!parsed.success) {
        toast.error(parsed.error.issues[0]?.message ?? "Alamat tidak lengkap.");
        return false;
      }
      setSedangSimpan(true);
      try {
        await alamatBuat(parsed.data);
        toast.success("Alamat tersimpan.");
        return true;
      } catch (err) {
        if (perluLogin(err)) {
          toast.error("Sesi berakhir — silakan masuk kembali.");
          router.push("/masuk");
        } else {
          toast.error(pesanErrorShop(err, "Gagal menyimpan alamat."));
        }
        return false;
      } finally {
        setSedangSimpan(false);
      }
    },
    [router],
  );

  const ubah = useCallback(
    async (
      id: number,
      input: Record<string, unknown> & { version: number },
    ): Promise<boolean> => {
      setSedangSimpan(true);
      try {
        await alamatUbah(id, input);
        toast.success("Alamat diperbarui.");
        return true;
      } catch (err) {
        toast.error(pesanErrorShop(err, "Gagal memperbarui alamat."));
        return false;
      } finally {
        setSedangSimpan(false);
      }
    },
    [],
  );

  const hapus = useCallback(async (id: number): Promise<boolean> => {
    try {
      await alamatHapus(id);
      toast.success("Alamat dihapus.");
      return true;
    } catch (err) {
      toast.error(pesanErrorShop(err, "Gagal menghapus alamat."));
      return false;
    }
  }, []);

  return { buat, ubah, hapus, sedangSimpan };
}

/** Toggle wishlist (hati) — optimistic + sync server. */
export function useWishlistAksi() {
  const router = useRouter();
  const toggleLokal = useWishlistStore((s) => s.toggleLokal);
  const refresh = useWishlistStore((s) => s.refresh);
  const [slugProses, setSlugProses] = useState<string | null>(null);

  const toggle = useCallback(
    async (slug: string): Promise<void> => {
      const parsed = ecomWishlistToggleSchema.safeParse({ slug });
      if (!parsed.success) return;
      const ditambahkan = toggleLokal(slug); // optimistic
      setSlugProses(slug);
      try {
        await wishlistToggle(slug);
        toast.success(
          ditambahkan ? "Ditambahkan ke wishlist." : "Dihapus dari wishlist.",
        );
      } catch (err) {
        await refresh(); // kembalikan state dari server
        if (perluLogin(err)) {
          toast.error("Masuk dulu untuk menyimpan wishlist.");
          router.push("/masuk?lanjut=/produk");
        } else {
          toast.error(pesanErrorShop(err, "Gagal mengubah wishlist."));
        }
      } finally {
        setSlugProses(null);
      }
    },
    [refresh, router, toggleLokal],
  );

  return { toggle, slugProses };
}
