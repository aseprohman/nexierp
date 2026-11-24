/**
 * Tipe & kosakata domain modul AI (AI-LLM — provider/model LLM multi-vendor,
 * harga historis, persona & pengetahuan, pemakaian & budget).
 *
 * Sumber: ddl/87 (ai_llm_provider, ai_llm_model, ai_llm_harga, ai_llm_pemakaian,
 * ai_persona, ai_pengetahuan) + kepemilikan persona/pengetahuan pindah dari
 * paket wa (kepemilikan modul AI — ddl/87). Keputusan pemilik 2026-11-23:
 * token TIDAK pernah diekspos ke UI — aplikasi hanya menampilkan nilai uang.
 *
 * Guard satu sumber (G11/G12): semua kosakata berprefix/akhiran `AI` agar
 * aman di barrel root; helper murni SATU versi dipakai FE & BE.
 */

// ---------------------------------------------------------------------------
// ENUM — cermin CREATE TYPE ddl/87 (urutan & ejaan persis)
// ---------------------------------------------------------------------------

export const ENVIRONMENT_AI = ["SANDBOX", "PRODUKSI"] as const;
export type EnvironmentAi = (typeof ENVIRONMENT_AI)[number];
export const LABEL_ENVIRONMENT_AI: Record<EnvironmentAi, string> = {
  SANDBOX: "Sandbox",
  PRODUKSI: "Produksi",
};

export const STATUS_KONFIGURASI_AI = [
  "DRAFT",
  "DIUJI",
  "AKTIF",
  "DINONAKTIFKAN",
] as const;
export type StatusKonfigurasiAi = (typeof STATUS_KONFIGURASI_AI)[number];
export const LABEL_STATUS_KONFIGURASI_AI: Record<StatusKonfigurasiAi, string> = {
  DRAFT: "Draf",
  DIUJI: "Diuji",
  AKTIF: "Aktif",
  DINONAKTIFKAN: "Dinonaktifkan",
};

/** enum_status_aktif — reuse utk model/persona/pengetahuan (suffix AI). */
export const STATUS_AKTIF_AI = ["AKTIF", "NONAKTIF"] as const;
export type StatusAktifAi = (typeof STATUS_AKTIF_AI)[number];
export const LABEL_STATUS_AKTIF_AI: Record<StatusAktifAi, string> = {
  AKTIF: "Aktif",
  NONAKTIF: "Nonaktif",
};

export const HASIL_PANGGILAN_AI = ["BERHASIL", "GAGAL"] as const;
export type HasilPanggilanAi = (typeof HASIL_PANGGILAN_AI)[number];
export const LABEL_HASIL_PANGGILAN_AI: Record<HasilPanggilanAi, string> = {
  BERHASIL: "Berhasil",
  GAGAL: "Gagal",
};

/** Sumber pemakaian — allowlist DIKETAI saja utk label UI; skema catat tetap
 * menerima string bebas max 50 (sumber baru tidak perlu ubah paket). */
export const SUMBER_PEMAKAIAN_AI = [
  "WA_CHATBOT",
  "UJI_KONEKSI",
  "EKSPERIMEN",
  "UJI_PERSONA",
] as const;
export type SumberPemakaianAi = (typeof SUMBER_PEMAKAIAN_AI)[number];
export const LABEL_SUMBER_PEMAKAIAN_AI: Record<SumberPemakaianAi, string> = {
  WA_CHATBOT: "Chatbot WA",
  UJI_KONEKSI: "Uji Koneksi",
  EKSPERIMEN: "Eksperimen",
  UJI_PERSONA: "Uji Persona",
};

// ---------------------------------------------------------------------------
// KODE ERROR — katalog AI-001..012 (STD-10)
// ---------------------------------------------------------------------------

export const KODE_ERROR_AI = {
  UNIK_BENTROK: "AI-001",
  PARAM_TIDAK_SAH: "AI-002",
  VERSI_BENTROK: "AI-003",
  TIDAK_DITEMUKAN: "AI-004",
  PROVIDER_TIDAK_AKTIF: "AI-005",
  API_KEY_TIDAK_ADA: "AI-006",
  VENDOR_GAGAL: "AI-007",
  BUDGET_LEBIH: "AI-008",
  HARGA_TIDAK_ADA: "AI-009",
  MODEL_TIDAK_AKTIF: "AI-010",
  DUK_TIDAK_DIDUKUNG: "AI-011",
  DOK_KOSONG: "AI-012",
  PROVIDER_DIGUNAKAN: "AI-013",
  MODEL_DIGUNAKAN: "AI-014",
  PERSONA_DIGUNAKAN: "AI-015",
} as const;
export type KodeErrorAi = (typeof KODE_ERROR_AI)[keyof typeof KODE_ERROR_AI];

/** Deskripsi berbahasa untuk UI (peta kode → pesan Indonesia). */
export const DESKRIPSI_KODE_ERROR_AI: Record<string, string> = {
  [KODE_ERROR_AI.UNIK_BENTROK]: "Data bentrok kunci unik — muat ulang lalu ulangi.",
  [KODE_ERROR_AI.PARAM_TIDAK_SAH]: "Parameter tidak sah.",
  [KODE_ERROR_AI.VERSI_BENTROK]:
    "Data berubah di server — muat ulang lalu ulangi (optimistic lock).",
  [KODE_ERROR_AI.TIDAK_DITEMUKAN]: "Data tidak ditemukan atau sudah dihapus.",
  [KODE_ERROR_AI.PROVIDER_TIDAK_AKTIF]:
    "Provider AI belum aktif — aktifkan konfigurasi provider dulu.",
  [KODE_ERROR_AI.API_KEY_TIDAK_ADA]:
    "API key provider belum tersimpan — isi kunci dulu sebelum dipakai.",
  [KODE_ERROR_AI.VENDOR_GAGAL]: "Vendor LLM gagal merespons — coba lagi nanti.",
  [KODE_ERROR_AI.BUDGET_LEBIH]:
    "Budget bulanan model sudah terlampaui — panggilan ditolak.",
  [KODE_ERROR_AI.HARGA_TIDAK_ADA]:
    "Harga model belum tersedia untuk tanggal berjalan — tambah baris harga dulu.",
  [KODE_ERROR_AI.MODEL_TIDAK_AKTIF]: "Model tidak aktif — aktifkan model dulu.",
  [KODE_ERROR_AI.PROVIDER_DIGUNAKAN]:
    "Provider masih punya model aktif — pindahkan/hapus modelnya dulu.",
  [KODE_ERROR_AI.MODEL_DIGUNAKAN]:
    "Model sudah dipakai mencatat pemakaian — nonaktifkan, jangan hapus (riwayat biaya harus hidup).",
  [KODE_ERROR_AI.PERSONA_DIGUNAKAN]:
    "Persona masih dipakai instance WhatsApp — lepas dari instance dulu.",
  [KODE_ERROR_AI.DUK_TIDAK_DIDUKUNG]:
    "Tipe dokumen tidak didukung — gunakan docx/xlsx/pptx/odt.",
  [KODE_ERROR_AI.DOK_KOSONG]:
    "Dokumen tidak berisi teks yang bisa diekstrak.",
};

// ---------------------------------------------------------------------------
// CFG-AI-01..02 — parameter konfigurasi modul (core_module_configs)
// ---------------------------------------------------------------------------

export const PARAM_AI_CFG = {
  /** Faktor markup biaya LLM (multiple atas harga vendor — AI-BR biaya). */
  FAKTOR_MARKUP: "CFG-AI-01",
  /** Ambang alert realisasi budget per model (persen — banner KPI). */
  AMBANG_ALERT: "CFG-AI-02",
} as const;
export type ParamAiCfg = (typeof PARAM_AI_CFG)[keyof typeof PARAM_AI_CFG];

/** Kunci modul di core_module_configs / registry modul. */
export const MODULE_KEY_AI = "ai-llm";

// ---------------------------------------------------------------------------
// HELPER MURNI — SATU versi FE & BE (G12; pola estimasiTokenWa)
// ---------------------------------------------------------------------------

/** Estimasi token kasar dari teks (~4 karakter/token) — pola estimasiTokenWa. */
export function estimasiTokenAi(teks: string): number {
  return Math.ceil(teks.length / 4);
}

/** Pembulatan uang 4 desimal (numeric(12,4) PG — hindari drift float). */
export function pembulatan4(x: number): number {
  return Math.round(x * 10000) / 10000;
}

/** Masukan kalkulasi biaya pemakaian LLM — harga per 1 juta token + markup. */
export interface MasukanBiayaAi {
  tokenInput: number;
  tokenCache: number;
  tokenCacheTulis: number;
  tokenOutput: number;
  hargaInput1m: number;
  hargaCache1m: number;
  hargaCacheTulis1m: number;
  hargaOutput1m: number;
  faktorMarkup: number;
}

/**
 * Kalkulasi biaya pemakaian LLM — SATU SUMBER FE & BE (G12):
 * biayaDasar = Σ(token × harga per 1jt) / 1.000.000 (pembulatan 4 desimal),
 * biaya = biayaDasar × faktorMarkup (CFG-AI-01).
 *
 * JSDoc keputusan pemilik 2026-11-23: token TIDAK pernah diekspos ke UI —
 * aplikasi hanya menampilkan nilai uang (biayaDasar/biaya).
 */
export function hitungBiayaPemakaianAi(m: MasukanBiayaAi): {
  biayaDasar: number;
  biaya: number;
} {
  const biayaDasar = pembulatan4(
    (m.tokenInput * m.hargaInput1m +
      m.tokenCache * m.hargaCache1m +
      m.tokenCacheTulis * m.hargaCacheTulis1m +
      m.tokenOutput * m.hargaOutput1m) /
      1_000_000,
  );
  return { biayaDasar, biaya: pembulatan4(biayaDasar * m.faktorMarkup) };
}

/** Satu baris harga model (ai_llm_harga — historis, mulaiBerlaku YYYY-MM-DD). */
export interface BarisHargaAi {
  mulaiBerlaku: string;
  hargaInput1m: number;
  hargaCache1m: number;
  hargaCacheTulis1m: number;
  hargaOutput1m: number;
}

/**
 * Pilih harga berlaku utk tanggalIso — baris `mulaiBerlaku` TERBESAR yang
 * ≤ tanggalIso (ISO date bisa dibanding leksikografis); null bila tidak ada.
 */
export function pilihHargaBerlakuAi(
  rows: readonly BarisHargaAi[],
  tanggalIso: string,
): BarisHargaAi | null {
  let terpilih: BarisHargaAi | null = null;
  for (const row of rows) {
    if (row.mulaiBerlaku <= tanggalIso) {
      if (!terpilih || row.mulaiBerlaku > terpilih.mulaiBerlaku) terpilih = row;
    }
  }
  return terpilih;
}

/**
 * Realisasi budget persen — null bila tanpa budget (NULL = tanpa batas);
 * budget <= 0 → 100 bila ada terpakai, 0 bila kosong; SELAIN itu TANPA clamp
 * — biarkan >100 terlihat (sinyal budget terlampaui di banner alert).
 */
export function realisasiBudgetAi(
  terpakai: number,
  budget: number | null,
): number | null {
  if (budget == null) return null;
  if (budget <= 0) return terpakai > 0 ? 100 : 0;
  return (100 * terpakai) / budget;
}
