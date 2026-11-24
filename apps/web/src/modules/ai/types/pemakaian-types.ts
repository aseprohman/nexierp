/**
 * Konstanta & helper murni NON-UI fitur PEMAKAIAN AI (dashboard biaya) —
 * format uang, peta warna hasil panggilan, konfigurasi kartu rekap KPI.
 * Keputusan pemilik 2026-11-23: label & JSDoc TIDAK menyebut token — UI
 * hanya menampilkan nilai uang (biaya/budget).
 */
import { CircleDollarSign, Cpu, TrendingUp, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { RekapPemakaianAiView } from "@nexierp/schemas";

import type { VarianBadgeAi } from "@/modules/ai/types/ai-ui-types";

/* ------------------------------------------------------------------ */
/* Format uang                                                         */
/* ------------------------------------------------------------------ */

/**
 * Format nilai uang AI per mata uang baris (Intl.NumberFormat gaya currency;
 * maks 4 desimal — harga per 1jt punya 6 desimal, hasil kali markup bisa
 * pecahan kecil). Mata uang non-ISO/ tak dikenal → fallback angka + kode.
 */
export function formatUangAi(nilai: number, mataUang: string): string {
  const aman = Number.isFinite(nilai) ? nilai : 0;
  try {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: mataUang,
      maximumFractionDigits: 4,
      minimumFractionDigits: 0,
    }).format(aman);
  } catch {
    return `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 4 }).format(aman)} ${mataUang}`;
  }
}

/** Durasi panggilan ms → detik ringkas (1 desimal bila pecahan). */
export function formatDurasiAi(durasiMs: number | null): string {
  if (durasiMs == null) return "—";
  const detik = durasiMs / 1000;
  return `${Number.isInteger(detik) ? detik : detik.toFixed(1)} dtk`;
}

/* ------------------------------------------------------------------ */
/* Peta warna & label                                                  */
/* ------------------------------------------------------------------ */

/** Hasil panggilan LLM: BERHASIL emerald (success) / GAGAL rose (destructive). */
export const PETA_WARNA_HASIL_AI: Record<string, VarianBadgeAi> = {
  BERHASIL: "success",
  GAGAL: "destructive",
};

/* ------------------------------------------------------------------ */
/* Konfigurasi kartu KPI rekap                                         */
/* ------------------------------------------------------------------ */

/** Satu kartu KPI dashboard biaya — nilai & hint sudah terformat. */
export interface KartuRekapAi {
  label: string;
  value: string;
  hint?: string;
  ikon: LucideIcon;
}

/**
 * Bangun 4 kartu KPI dari rekap: Total Biaya Bulan Ini, Total Keseluruhan,
 * Jumlah Model Terpakai, Model Teratas (biaya bulan ini terbesar).
 * Murni — komponen hanya memetakan ke KpiCard.
 */
export function bangunKartuRekapAi(rekap: RekapPemakaianAiView): KartuRekapAi[] {
  const teratas = [...rekap.perModel].sort(
    (a, b) => b.biayaBulanIni - a.biayaBulanIni,
  )[0];
  return [
    {
      label: "Total Biaya Bulan Ini",
      value: formatUangAi(rekap.totalBiayaBulanIni, rekap.mataUang),
      hint: `Periode ${rekap.bulan}`,
      ikon: CircleDollarSign,
    },
    {
      label: "Total Keseluruhan",
      value: formatUangAi(rekap.totalBiaya, rekap.mataUang),
      hint: "Akumulasi sejak awal catatan",
      ikon: Wallet,
    },
    {
      label: "Model Terpakai",
      value: String(rekap.perModel.length),
      hint: "Model dengan pemakaian bulan ini",
      ikon: Cpu,
    },
    {
      label: "Model Teratas",
      value: teratas ? teratas.modelKode : "—",
      hint: teratas
        ? `${formatUangAi(teratas.biayaBulanIni, rekap.mataUang)} bulan ini`
        : "Belum ada pemakaian",
      ikon: TrendingUp,
    },
  ];
}

/** Normalisasi sort default list-controls (-createdAt) → kolom view pemakaian. */
export function sortPemakaianAi(sort: string): string {
  return sort === "-createdAt" ? "-waktu" : sort.replace("createdAt", "waktu");
}
