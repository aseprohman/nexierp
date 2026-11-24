/**
 * Hook AKSI pesanan — checkout, ongkir, batal, konfirmasi terima, bukti
 * transfer, refund, review. Wiring toast + pemetaan error lahir di sini.
 */

"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import {
  checkoutBuat,
  ongkirHitung,
  pesananBatal,
  pesananKonfirmasiTerima,
  pesananKirimBukti,
  pesananRefund,
  reviewBuat,
} from "@/modules/shop/api/pesanan-api";
import { pesanErrorShop, perluLogin } from "@/modules/shop/errors/shop-errors";
import { unggahBuktiTransfer } from "@/lib/upload";
import { useKeranjangStore } from "@/stores/keranjang-store";
import type { EcomOpsiKirimView, EcomPesananWebView } from "@nexierp/schemas";

/** Hitung ongkir — balik kalkulasi utk pemilihan opsi langkah 2. */
export function useOngkirAksi() {
  const [sedangHitung, setSedangHitung] = useState(false);

  const hitung = useCallback(
    async (
      idCoreKelurahanKirim: number,
      beratGramTotal: number,
    ): Promise<EcomOpsiKirimView | null> => {
      setSedangHitung(true);
      try {
        return await ongkirHitung({ idCoreKelurahanKirim, beratGramTotal });
      } catch (err) {
        if (perluLogin(err)) {
          toast.error("Sesi berakhir — silakan masuk kembali.");
        } else {
          toast.error(pesanErrorShop(err, "Gagal menghitung ongkir."));
        }
        return null;
      } finally {
        setSedangHitung(false);
      }
    },
    [],
  );

  return { hitung, sedangHitung };
}

/** Aksi pesanan utama — satu pintu untuk semua mutasi pesanan. */
export function usePesananAksi() {
  const router = useRouter();
  const refreshKeranjang = useKeranjangStore((s) => s.refresh);
  const [sedangProses, setSedangProses] = useState(false);

  const checkout = useCallback(
    async (input: Parameters<typeof checkoutBuat>[0]): Promise<boolean> => {
      setSedangProses(true);
      try {
        const pesanan = await checkoutBuat(input);
        await refreshKeranjang();
        toast.success(`Pesanan ${pesanan.nomor} dibuat.`);
        router.push(`/pembayaran/${encodeURIComponent(pesanan.nomor)}`);
        return true;
      } catch (err) {
        if (perluLogin(err)) {
          toast.error("Sesi berakhir — silakan masuk kembali.");
          router.push("/masuk?lanjut=/checkout");
        } else {
          toast.error(pesanErrorShop(err, "Checkout gagal — periksa kembali data."));
        }
        return false;
      } finally {
        setSedangProses(false);
      }
    },
    [refreshKeranjang, router],
  );

  const batal = useCallback(
    async (nomor: string, version: number, alasanBatal: string): Promise<boolean> => {
      setSedangProses(true);
      try {
        await pesananBatal(nomor, { version, alasanBatal });
        toast.success(`Pesanan ${nomor} dibatalkan.`);
        return true;
      } catch (err) {
        toast.error(pesanErrorShop(err, "Gagal membatalkan pesanan."));
        return false;
      } finally {
        setSedangProses(false);
      }
    },
    [],
  );

  const konfirmasiTerima = useCallback(
    async (nomor: string, version: number): Promise<boolean> => {
      setSedangProses(true);
      try {
        await pesananKonfirmasiTerima(nomor, version);
        toast.success("Pesanan dikonfirmasi diterima. Terima kasih!");
        return true;
      } catch (err) {
        toast.error(pesanErrorShop(err, "Gagal konfirmasi penerimaan."));
        return false;
      } finally {
        setSedangProses(false);
      }
    },
    [],
  );

  const kirimBukti = useCallback(
    async (nomor: string, file: File, referensiBank?: string | null): Promise<boolean> => {
      setSedangProses(true);
      try {
        const buktiFileId = await unggahBuktiTransfer(file);
        await pesananKirimBukti(nomor, { buktiFileId, referensiBank });
        toast.success("Bukti transfer terkirim — menunggu verifikasi.");
        return true;
      } catch (err) {
        toast.error(pesanErrorShop(err, "Gagal mengirim bukti transfer."));
        return false;
      } finally {
        setSedangProses(false);
      }
    },
    [],
  );

  const refund = useCallback(
    async (nomor: string, alasan: string, itemAlasan?: string | null): Promise<boolean> => {
      setSedangProses(true);
      try {
        await pesananRefund(nomor, { alasan, itemAlasan });
        toast.success("Pengajuan refund terkirim — menunggu keputusan CS.");
        return true;
      } catch (err) {
        toast.error(pesanErrorShop(err, "Gagal mengajukan refund."));
        return false;
      } finally {
        setSedangProses(false);
      }
    },
    [],
  );

  const tulisReview = useCallback(
    async (input: {
      nomorPesanan: string;
      slugProduk: string;
      rating: number;
      isi: string;
    }): Promise<boolean> => {
      setSedangProses(true);
      try {
        await reviewBuat(input);
        toast.success("Ulasan terkirim — menunggu moderasi.");
        return true;
      } catch (err) {
        toast.error(pesanErrorShop(err, "Gagal mengirim ulasan."));
        return false;
      } finally {
        setSedangProses(false);
      }
    },
    [],
  );

  /** Refresh detail setelah aksi sukses (bila pemanggil memegang muat). */
  const selesai = useCallback(
    (hasil: boolean, muat: () => void) => {
      if (hasil) muat();
    },
    [],
  );

  return {
    checkout,
    batal,
    konfirmasiTerima,
    kirimBukti,
    refund,
    tulisReview,
    sedangProses,
    selesai,
  };
}

/** Tipe hasil checkout untuk ringkasan. */
export type { EcomPesananWebView };
