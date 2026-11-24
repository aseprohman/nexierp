/**
 * View respons modul AI — kontrak kunci CERMIN respons controller (guard G8).
 * numeric PG → number saat baca; waktu ISO string; master ber-`version`
 * (If-Match), pemakaian append-only tanpa version (pola pgw views).
 * Keputusan pemilik 2026-11-23: token TIDAK pernah diekspos ke UI — view
 * pemakaian hanya membawa nilai uang.
 */
import { z } from "zod";

import {
  ENVIRONMENT_AI,
  HASIL_PANGGILAN_AI,
  STATUS_AKTIF_AI,
  STATUS_KONFIGURASI_AI,
} from "./tipe";

const iso = z.string();
const id = z.number().int();
const entityId = z.string().uuid();
const money = z.number();

// ---------------------------------------------------------------------------
// PROVIDER LLM
// ---------------------------------------------------------------------------

export const providerAiViewSchema = z.object({
  id,
  entityId,
  kode: z.string(),
  nama: z.string(),
  environment: z.enum(ENVIRONMENT_AI),
  baseUrl: z.string().nullable(),
  /** Kunci TIDAK PERNAH dikirim ke klien — hanya penanda sudah disimpan. */
  apiKeyDisimpan: z.boolean(),
  status: z.enum(STATUS_KONFIGURASI_AI),
  keterangan: z.string().nullable(),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type ProviderAiView = z.infer<typeof providerAiViewSchema>;

// ---------------------------------------------------------------------------
// MODEL LLM
// ---------------------------------------------------------------------------

export const modelAiViewSchema = z.object({
  id,
  entityId,
  idAiProvider: id,
  providerKode: z.string(),
  providerNama: z.string(),
  kode: z.string(),
  nama: z.string(),
  konteksWindow: z.number().int().nullable(),
  maxOutput: z.number().int().nullable(),
  /** DALAM UANG per bulan kalendar; NULL = tanpa batas — bukan token. */
  budgetBulanan: money.nullable(),
  mataUang: z.string(),
  status: z.enum(STATUS_AKTIF_AI),
  keterangan: z.string().nullable(),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type ModelAiView = z.infer<typeof modelAiViewSchema>;

// ---------------------------------------------------------------------------
// HARGA (ai_llm_harga — baris historis append; harga lama tidak di-UPDATE)
// ---------------------------------------------------------------------------

export const hargaAiViewSchema = z.object({
  id,
  entityId,
  idAiModel: id,
  modelKode: z.string(),
  modelNama: z.string(),
  /** Tanggal mulai berlaku (YYYY-MM-DD). */
  mulaiBerlaku: iso,
  hargaInput1m: money,
  hargaCache1m: money,
  hargaCacheTulis1m: money,
  hargaOutput1m: money,
  sumberHarga: z.string().nullable(),
  createdAt: iso,
});
export type HargaAiView = z.infer<typeof hargaAiViewSchema>;

// ---------------------------------------------------------------------------
// PEMAKAIAN (append-only — tanpa version)
// ---------------------------------------------------------------------------

/**
 * TANPA kolom token — aplikasi hanya menampilkan nilai uang (keputusan
 * pemilik 2026-11-23). Token tetap tersimpan server utk audit, tidak pernah
 * keluar lewat view ini.
 */
export const pemakaianAiViewSchema = z.object({
  id,
  entityId,
  providerKode: z.string(),
  providerNama: z.string(),
  modelKode: z.string(),
  modelNama: z.string(),
  mataUang: z.string(),
  faktorMarkup: money,
  biayaDasar: money,
  biaya: money,
  hasil: z.enum(HASIL_PANGGILAN_AI),
  sumber: z.string(),
  entityIdSumber: z.string().nullable(),
  durasiMs: z.number().int().nullable(),
  waktu: iso,
});
export type PemakaianAiView = z.infer<typeof pemakaianAiViewSchema>;

/** Rekap pemakaian bulanan per model & per sumber — KPI budget + ambang alert. */
export const rekapPemakaianAiViewSchema = z.object({
  /** Periode rekap (YYYY-MM). */
  bulan: z.string(),
  mataUang: z.string(),
  totalBiayaBulanIni: money,
  totalBiaya: money,
  /** Ambang alert realisasi (persen — CFG-AI-02). */
  ambangAlert: z.number(),
  perModel: z.array(
    z.object({
      modelKode: z.string(),
      modelNama: z.string(),
      providerKode: z.string(),
      providerNama: z.string(),
      biayaBulanIni: money,
      biayaTotal: money,
      budgetBulanan: money.nullable(),
      realisasiPersen: money.nullable(),
      lewatAmbang: z.boolean(),
    }),
  ),
  perSumber: z.array(
    z.object({
      sumber: z.string(),
      biayaBulanIni: money,
      jumlahPanggilan: id,
    }),
  ),
});
export type RekapPemakaianAiView = z.infer<typeof rekapPemakaianAiViewSchema>;

// ---------------------------------------------------------------------------
// PERSONA & PENGETAHUAN (pindahan kepemilikan dari paket wa — ddl/87)
// ---------------------------------------------------------------------------

export const personaAiViewSchema = z.object({
  id,
  entityId,
  nama: z.string(),
  karakter: z.string().nullable(),
  gayaBahasa: z.string().nullable(),
  batasan: z.string().nullable(),
  bahasa: z.string(),
  contohFewShot: z.string().nullable(),
  status: z.enum(STATUS_AKTIF_AI),
  revisi: z.number().int(),
  /** Nama instance WA yang mereferensikan persona (guard UI WA-BR13). */
  dipakaiInstance: z.array(z.string()).default([]),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type PersonaAiView = z.infer<typeof personaAiViewSchema>;

export const pengetahuanAiViewSchema = z.object({
  id,
  entityId,
  judul: z.string(),
  isi: z.string(),
  kategori: z.string(),
  prioritas: z.number().int(),
  idCoreFiles: id.nullable(),
  status: z.enum(STATUS_AKTIF_AI),
  revisi: z.number().int(),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type PengetahuanAiView = z.infer<typeof pengetahuanAiViewSchema>;

/** Hasil impor dokumen office → pengetahuan (officeparser — chunking server). */
export const pengetahuanAiImporViewSchema = z.object({
  idCoreFiles: id.nullable(),
  namaFile: z.string(),
  totalChunk: z.number().int(),
  totalKarakter: z.number().int(),
  kategori: z.string(),
});
export type PengetahuanAiImporView = z.infer<typeof pengetahuanAiImporViewSchema>;

/**
 * Satu grup pengetahuan PER FILE (agregat chunk by id_core_files) — baris
 * tab "Per File" halaman pengetahuan; rincian chunk diambil via list
 * `?idCoreFiles=`. id_core_files selalu terisi pada grup (entri text-input
 * tanpa file tidak masuk grup ini).
 */
export const pengetahuanGrupFileAiViewSchema = z.object({
  idCoreFiles: id,
  namaFile: z.string(),
  kategori: z.string(),
  prioritas: z.number().int(),
  totalChunk: z.number().int(),
  totalKarakter: z.number().int(),
  jumlahAktif: z.number().int(),
  jumlahNonaktif: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
});
export type PengetahuanGrupFileAiView = z.infer<typeof pengetahuanGrupFileAiViewSchema>;

/**
 * Hasil uji koneksi PROVIDER + MODEL terpilih (panggilan nyata kecil ke
 * vendor — tercatat ai_pemakaian sumber UJI_KONEKSI); biaya/teks null bila
 * panggilan gagal (detail menjelaskan).
 */
export const ujiModelHasilAiViewSchema = z.object({
  hasil: z.enum(["LULUS", "GAGAL"]),
  detail: z.string(),
  providerKode: z.string(),
  modelKode: z.string(),
  teks: z.string().nullable(),
  biaya: money.nullable(),
  mataUang: z.string().nullable(),
  durasiMs: z.number().int().nullable(),
});
export type UjiModelHasilAiView = z.infer<typeof ujiModelHasilAiViewSchema>;
