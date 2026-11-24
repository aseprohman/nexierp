/**
 * Hook AKSI auth — masuk, daftar (registrasi via aktivasi email — ddl/81),
 * aktivasi, kirim-ulang, keluar, lupa/reset sandi. Setelah login sukses:
 * klaim keranjang & wishlist tamu (x-device-key → member), refresh seluruh
 * store, lalu kembali ke `lanjut` (default /akun).
 */

"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import {
  authAktivasi,
  authDaftar,
  authKeluar,
  authKirimUlangAktivasi,
  authMasuk,
} from "@/lib/auth-client";
import { keranjangKlaim } from "@/modules/shop/api/keranjang-api";
import { pesanErrorShop } from "@/modules/shop/errors/shop-errors";
import { wishlistKlaim } from "@/modules/shop/api/member-api";
import { useAuthStore } from "@/stores/auth-store";
import { useKeranjangStore } from "@/stores/keranjang-store";
import { useWishlistStore } from "@/stores/wishlist-store";
import { apiPost, ApiError } from "@/lib/api-client";

/** Sinkronisasi pasca-login: klaim sesi tamu + hydrate ulang semua store. */
async function sinkronPascaLogin(): Promise<void> {
  await keranjangKlaim();
  await wishlistKlaim();
  await Promise.all([
    useAuthStore.getState().hydrate(),
    useKeranjangStore.getState().refresh(),
    useWishlistStore.getState().refresh(),
  ]);
}

/** Aksi auth — komponen form memanggil aksi.masuk(v) dsb. */
export function useAuthAksi() {
  const router = useRouter();
  const clearAuth = useAuthStore((s) => s.clear);
  const refreshKeranjang = useKeranjangStore((s) => s.refresh);
  const refreshWishlist = useWishlistStore((s) => s.refresh);
  const [sedangProses, setSedangProses] = useState(false);

  const masuk = useCallback(
    async (username: string, password: string, lanjut?: string): Promise<boolean> => {
      setSedangProses(true);
      try {
        await authMasuk({ username, password });
        await sinkronPascaLogin();
        toast.success("Selamat datang kembali!");
        router.replace(lanjut && lanjut.startsWith("/") ? lanjut : "/akun");
        return true;
      } catch (err) {
        toast.error(pesanErrorShop(err, "Email/username atau sandi salah."));
        return false;
      } finally {
        setSedangProses(false);
      }
    },
    [router],
  );

  const daftar = useCallback(
    async (input: {
      email: string;
      nama: string;
      telepon?: string | null;
      sandi: string;
    }): Promise<boolean> => {
      setSedangProses(true);
      try {
        // POST /auth/register core — akun dibuat NONAKTIF + tautan aktivasi
        // dikirim ke email (ddl/81). TANPA auto-login: masuk ditolak sampai
        // tautan diemail diklik → arahkan ke halaman masuk ber-banner info.
        await authDaftar(input);
        toast.success(
          "Registrasi berhasil — buka tautan aktivasi yang dikirim ke email Anda.",
          { duration: 8000 },
        );
        router.replace(
          `/masuk?daftar=1&email=${encodeURIComponent(input.email)}`,
        );
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          toast.error("Email sudah terdaftar — silakan masuk.");
        } else {
          toast.error(pesanErrorShop(err, "Pendaftaran gagal — coba lagi."));
        }
        return false;
      } finally {
        setSedangProses(false);
      }
    },
    [router],
  );

  /** Aktivasi akun via token tautan email — return status untuk panel. */
  const aktivasi = useCallback(async (token: string): Promise<boolean> => {
    setSedangProses(true);
    try {
      await authAktivasi(token);
      toast.success("Akun berhasil diaktivasi — silakan masuk.");
      return true;
    } catch (err) {
      toast.error(
        pesanErrorShop(err, "Token aktivasi tidak valid atau kedaluwarsa."),
      );
      return false;
    } finally {
      setSedangProses(false);
    }
  }, []);

  /** Kirim ulang tautan aktivasi — selalu ok (server anti-enumerasi). */
  const kirimUlangAktivasi = useCallback(async (email: string): Promise<boolean> => {
    setSedangProses(true);
    try {
      await authKirimUlangAktivasi(email);
      toast.success(
        "Bila akun menunggu aktivasi, tautan baru telah dikirim — periksa email Anda.",
      );
      return true;
    } catch (err) {
      toast.error(pesanErrorShop(err, "Gagal mengirim ulang tautan aktivasi."));
      return false;
    } finally {
      setSedangProses(false);
    }
  }, []);

  const keluar = useCallback(async (): Promise<void> => {
    await authKeluar();
    clearAuth();
    refreshKeranjang(); // kembali ke sesi tamu (x-device-key)
    refreshWishlist();
    toast.success("Anda telah keluar dari akun.");
    router.replace("/");
  }, [clearAuth, refreshKeranjang, refreshWishlist, router]);

  const lupaSandi = useCallback(async (email: string): Promise<boolean> => {
    setSedangProses(true);
    try {
      // POST /auth/forgot-password core — bentuk ecomMemberLupaSandiSchema.
      await apiPost("/auth/forgot-password", { email });
      toast.success("Tautan reset sandi dikirim — periksa email Anda.");
      return true;
    } catch (err) {
      toast.error(pesanErrorShop(err, "Gagal mengirim tautan reset."));
      return false;
    } finally {
      setSedangProses(false);
    }
  }, []);

  const resetSandi = useCallback(
    async (token: string, sandiBaru: string): Promise<boolean> => {
      setSedangProses(true);
      try {
        // POST /auth/reset-password core — bentuk ecomMemberResetSandiSchema.
        await apiPost("/auth/reset-password", { token, sandiBaru });
        toast.success("Sandi berhasil diubah — silakan masuk.");
        return true;
      } catch (err) {
        toast.error(pesanErrorShop(err, "Reset sandi gagal — token mungkin kedaluwarsa."));
        return false;
      } finally {
        setSedangProses(false);
      }
    },
    [],
  );

  return {
    masuk,
    daftar,
    aktivasi,
    kirimUlangAktivasi,
    keluar,
    lupaSandi,
    resetSandi,
    sedangProses,
  };
}
