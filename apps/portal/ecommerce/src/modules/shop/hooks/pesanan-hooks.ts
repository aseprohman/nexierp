/**
 * Hooks DATA fitur pesanan — list, detail, timeline riwayat. Aksi mutasi di
 * pesanan-aksi-hooks.ts. Tanpa react-query (dep portal disengaja ringkas):
 * pola promise-chain di effect (setState HANYA dalam callback async — tidak
 * ada setState sinkron di badan effect) + flag hidup anti race unmount.
 */

"use client";

import { useCallback, useEffect, useState } from "react";

import { channelBayarList, pembayaranGateway, pesananDetail, pesananList, pesananRiwayat,
  pesananUlasan } from "@/modules/shop/api/pesanan-api";
import type {
  EcomChannelBayarView,
  EcomPembayaranGatewayView,
  EcomPesananRiwayatView,
  EcomPesananWebView,
  EcomUlasanPesananView,
} from "@nexierp/schemas";

/** Layar bayar GATEWAY — VA/QRIS generated; polling 10 dtk selama `aktif`
 *  (menunggu pembayaran) agar status TERBAYAR dari webhook M52 tampil sendiri. */
export function usePembayaranGateway(nomor: string, aktif: boolean) {
  const [data, setData] = useState<EcomPembayaranGatewayView | null>(null);
  const [status, setStatus] = useState<"idle" | "memuat" | "siap">("memuat");
  const [gagal, setGagal] = useState<string | null>(null);

  useEffect(() => {
    let hidup = true;
    const muat = () => {
      pembayaranGateway(nomor)
        .then((d) => {
          if (!hidup) return;
          setData(d);
          setGagal(null);
          setStatus("siap");
        })
        .catch(() => {
          if (!hidup) return;
          setGagal("Gagal memuat data pembayaran.");
          setStatus("siap");
        });
    };
    muat();
    if (!aktif) return () => {
      hidup = false;
    };
    const timer = setInterval(muat, 10_000);
    return () => {
      hidup = false;
      clearInterval(timer);
    };
  }, [nomor, aktif]);

  return { data, status, gagal };
}

/** Channel bayar GATEWAY (channel AKTIF admin — checkout step 3). Kosong =
 * gateway tak tersedia; dimuat sekali per kunjungan halaman checkout. */
export function useChannelBayar() {
  const [data, setData] = useState<EcomChannelBayarView[]>([]);
  const [status, setStatus] = useState<"idle" | "memuat" | "siap">("memuat");

  useEffect(() => {
    let hidup = true;
    channelBayarList()
      .then((daftar) => {
        if (!hidup) return;
        setData(daftar);
        setStatus("siap");
      })
      .catch(() => {
        if (!hidup) return;
        setData([]);
        setStatus("siap");
      });
    return () => {
      hidup = false;
    };
  }, []);

  return { data, status };
}

/** Daftar pesanan member (paged ringkas). */
export function usePesananList(page = 1) {
  const [data, setData] = useState<EcomPesananWebView[]>([]);
  const [status, setStatus] = useState<"idle" | "memuat" | "siap">("memuat");
  const [gagal, setGagal] = useState<string | null>(null);

  useEffect(() => {
    let hidup = true;
    pesananList(page)
      .then((res) => {
        if (!hidup) return;
        setData(res.data);
        setGagal(null);
        setStatus("siap");
      })
      .catch(() => {
        if (!hidup) return;
        setGagal("Gagal memuat daftar pesanan.");
        setStatus("siap");
      });
    return () => {
      hidup = false;
    };
  }, [page]);

  return { data, status, gagal };
}

/** Detail satu pesanan + timeline — dipakai pembayaran & detail pesanan.
 *  Auto-reload status per 10 DETIK (silent — tanpa flicker "memuat") SELAMA
 *  `pesanan.status === "MENUNGGU_PEMBAYARAN"`: status TERBAYAR dari webhook
 *  M52 (gateway) / verifikasi transfer tampil sendiri tanpa refresh manual. */
export function usePesananDetail(nomor: string, awal?: EcomPesananWebView | null) {
  const [pesanan, setPesanan] = useState<EcomPesananWebView | null>(awal ?? null);
  const [riwayat, setRiwayat] = useState<EcomPesananRiwayatView[]>([]);
  const [ulasan, setUlasan] = useState<EcomUlasanPesananView[]>([]);
  const [status, setStatus] = useState<"idle" | "memuat" | "siap">("memuat");
  const [gagal, setGagal] = useState<string | null>(null);

  useEffect(() => {
    let hidup = true;
    Promise.all([pesananDetail(nomor), pesananRiwayat(nomor), pesananUlasan(nomor)])
      .then(([detail, timeline, daftarUlasan]) => {
        if (!hidup) return;
        setPesanan(detail);
        setRiwayat(timeline);
        setUlasan(daftarUlasan);
        setGagal(null);
        setStatus("siap");
      })
      .catch(() => {
        if (!hidup) return;
        setGagal("Gagal memuat pesanan — coba muat ulang.");
        setStatus("siap");
      });
    return () => {
      hidup = false;
    };
  }, [nomor]);

  /** Muat ulang manual (dipanggil dari handler/aksi — bukan effect). */
  const muat = useCallback(async () => {
    setStatus("memuat");
    try {
      const [detail, timeline] = await Promise.all([
        pesananDetail(nomor),
        pesananRiwayat(nomor),
      ]);
      setPesanan(detail);
      setRiwayat(timeline);
      setGagal(null);
    } catch {
      setGagal("Gagal memuat pesanan — coba muat ulang.");
    }
    setStatus("siap");
  }, [nomor]);

  // Polling silent 10 dtk — hanya saat MENUNGGU_PEMBAYARAN (data terbaru,
  // status UI tetap "siap" — anti flicker); berhenti otomatis pasca bayar.
  const menungguBayar = pesanan?.status === "MENUNGGU_PEMBAYARAN";
  useEffect(() => {
    if (!menungguBayar) return;
    let hidup = true;
    const timer = setInterval(() => {
      pesananDetail(nomor)
        .then((detail) => {
          if (!hidup) return;
          setPesanan(detail);
          setGagal(null);
        })
        .catch(() => {
          /* gagal satu siklus — interval berikutnya mencoba lagi */
        });
    }, 10_000);
    return () => {
      hidup = false;
      clearInterval(timer);
    };
  }, [nomor, menungguBayar]);

  return { pesanan, riwayat, status, gagal, setPesanan, muat, ulasan };
}
