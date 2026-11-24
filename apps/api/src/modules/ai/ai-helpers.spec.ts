/**
 * Spec unit murni modul AI (AI LLM PROVIDER) — helper SATU SUMBER di
 * `@nexierp/schemas` (ai/tipe.ts — dipakai FE & BE, guard G12) + helper
 * domain murni modul (domain/kalkulasi.ts — tanpa Nest/DB).
 *
 * Yang diuji: kalkulasi biaya pemakaian LLM `hitungBiayaPemakaianAi`
 * (harga nol / markup CFG-AI-01 / pembulatan 4 desimal — biayaDasar ×
 * faktor), pemilihan harga berlaku `pilihHargaBerlakuAi` (kosong / tepat /
 * sebelum berlaku), realisasi budget `realisasiBudgetAi` (null / nol /
 * >100 tanpa clamp), dan cuplikan jawaban uji model `cuplikanTeks`
 * (trim + maks 160).
 *
 * Tanpa DB / Nest — import dari `@nexierp/schemas` + domain modul sendiri.
 */
import {
  hitungBiayaPemakaianAi,
  pilihHargaBerlakuAi,
  realisasiBudgetAi,
  type BarisHargaAi,
} from "@nexierp/schemas";

import { cuplikanTeks } from "@/modules/ai/domain/kalkulasi";

/** Baris harga uji — konvensi penamaan 1M di schemas. */
const baris = (mulaiBerlaku: string, hargaInput1m = 0): BarisHargaAi => ({
  mulaiBerlaku,
  hargaInput1m,
  hargaCache1m: 0,
  hargaCacheTulis1m: 0,
  hargaOutput1m: 0,
});

describe("AI — helper domain murni (paket schemas + domain modul)", () => {
  describe("hitungBiayaPemakaianAi (biayaDasar = Σ token×harga/1jt; biaya = ×faktor)", () => {
    it("harga nol semua komponen → biayaDasar 0 & biaya 0 (vendor tanpa komponen terpakai)", () => {
      const hasil = hitungBiayaPemakaianAi({
        tokenInput: 1_000_000,
        tokenCache: 0,
        tokenCacheTulis: 0,
        tokenOutput: 1_000_000,
        hargaInput1m: 0,
        hargaCache1m: 0,
        hargaCacheTulis1m: 0,
        hargaOutput1m: 0,
        faktorMarkup: 3,
      });
      expect(hasil.biayaDasar).toBe(0);
      expect(hasil.biaya).toBe(0);
    });

    it("markup 3 (CFG-AI-01 default) — biaya = biayaDasar × 3", () => {
      // 1jt input @ $1/1jt + 1jt output @ $2/1jt → biayaDasar 3; biaya 9.
      const hasil = hitungBiayaPemakaianAi({
        tokenInput: 1_000_000,
        tokenCache: 0,
        tokenCacheTulis: 0,
        tokenOutput: 1_000_000,
        hargaInput1m: 1,
        hargaCache1m: 0,
        hargaCacheTulis1m: 0,
        hargaOutput1m: 2,
        faktorMarkup: 3,
      });
      expect(hasil.biayaDasar).toBe(3);
      expect(hasil.biaya).toBe(9);
    });

    it("token parsial — skala linear per 1jt (100rb @ $3/1jt → 0.3)", () => {
      const hasil = hitungBiayaPemakaianAi({
        tokenInput: 100_000,
        tokenCache: 0,
        tokenCacheTulis: 0,
        tokenOutput: 0,
        hargaInput1m: 3,
        hargaCache1m: 0,
        hargaCacheTulis1m: 0,
        hargaOutput1m: 0,
        faktorMarkup: 1,
      });
      expect(hasil.biayaDasar).toBeCloseTo(0.3, 10);
      expect(hasil.biaya).toBeCloseTo(0.3, 10);
    });

    it("pembulatan 4 desimal — hasil float drift dibulatkan (0.1+0.2 gaya)", () => {
      // 300.000 token @ $1/1jt = 0.3; 700.000 @ $1/1jt = 0.7 → 1.0 persis.
      const hasil = hitungBiayaPemakaianAi({
        tokenInput: 300_000,
        tokenCache: 700_000,
        tokenCacheTulis: 0,
        tokenOutput: 0,
        hargaInput1m: 1,
        hargaCache1m: 1,
        hargaCacheTulis1m: 0,
        hargaOutput1m: 0,
        faktorMarkup: 3,
      });
      expect(hasil.biayaDasar).toBe(1);
      expect(hasil.biaya).toBe(3);
      expect(Number.isInteger(hasil.biayaDasar)).toBe(true);
    });

    it("pembulatan 4 desimal — markup menghasilkan pecahan ≤4 angka", () => {
      // biayaDasar 0.12345 → dibulatkan 0.1235; ×3 = 0.3705 (4 desimal).
      const hasil = hitungBiayaPemakaianAi({
        tokenInput: 123_450,
        tokenCache: 0,
        tokenCacheTulis: 0,
        tokenOutput: 0,
        hargaInput1m: 1,
        hargaCache1m: 0,
        hargaCacheTulis1m: 0,
        hargaOutput1m: 0,
        faktorMarkup: 3,
      });
      expect(hasil.biayaDasar).toBeCloseTo(0.1235, 6);
      expect(hasil.biaya).toBeCloseTo(0.3705, 6);
      expect(String(hasil.biaya).replace("-", "").split(".")[1]?.length ?? 0).toBeLessThanOrEqual(4);
    });
  });

  describe("pilihHargaBerlakuAi (baris mulaiBerlaku TERBESAR ≤ tanggalIso)", () => {
    const daftar: BarisHargaAi[] = [
      baris("2026-01-01", 1),
      baris("2026-06-15", 2),
      baris("2027-01-01", 3),
    ];

    it("daftar kosong → null (sinyal error AI-009 di service)", () => {
      expect(pilihHargaBerlakuAi([], "2026-06-01")).toBeNull();
    });

    it("tepat tanggal berlaku → baris itu (batas inklusif ≤)", () => {
      expect(pilihHargaBerlakuAi(daftar, "2026-06-15")?.hargaInput1m).toBe(2);
    });

    it("sebelum baris pertama berlaku → null (belum ada harga berlaku)", () => {
      expect(pilihHargaBerlakuAi(daftar, "2025-12-31")).toBeNull();
    });

    it("di antara dua baris → baris terbesar yang ≤ tanggal (bukan baris termuda)", () => {
      expect(pilihHargaBerlakuAi(daftar, "2026-07-01")?.hargaInput1m).toBe(2);
      expect(pilihHargaBerlakuAi(daftar, "2026-06-14")?.hargaInput1m).toBe(1);
    });

    it("setelah semua → baris terakhir (2027)", () => {
      expect(pilihHargaBerlakuAi(daftar, "2027-06-01")?.hargaInput1m).toBe(3);
    });
  });

  describe("realisasiBudgetAi (persen; null budget = tanpa batas; tanpa clamp)", () => {
    it("budget null → null (tanpa batas — tidak ada persen)", () => {
      expect(realisasiBudgetAi(123.45, null)).toBeNull();
    });

    it("budget 0 → 100 bila ada terpakai, 0 bila kosong", () => {
      expect(realisasiBudgetAi(5, 0)).toBe(100);
      expect(realisasiBudgetAi(0, 0)).toBe(0);
    });

    it("100 bila persis budget; >100 TANPA clamp (sinyal lewat di banner)", () => {
      expect(realisasiBudgetAi(50, 50)).toBe(100);
      expect(realisasiBudgetAi(75, 50)).toBe(150);
    });

    it("proporsional — 40 dari 80 → 50", () => {
      expect(realisasiBudgetAi(40, 80)).toBeCloseTo(50, 10);
    });
  });

  describe("cuplikanTeks (detail hasil uji model — trim + maks 160)", () => {
    it("teks pendek → utuh setelah trim (tanpa elipsis)", () => {
      expect(cuplikanTeks("  halo dunia  ")).toBe("halo dunia");
      expect(cuplikanTeks("")).toBe("");
      expect(cuplikanTeks("   ")).toBe("");
    });

    it("teks > 160 char terpotong + elipsis (total maks 160 char)", () => {
      const panjang = "a".repeat(200);
      const hasil = cuplikanTeks(panjang);
      expect(hasil.length).toBe(160);
      expect(hasil.startsWith("a".repeat(159))).toBe(true);
      expect(hasil.endsWith("…")).toBe(true);
    });

    it("teks persis 160 char → tidak terpotong (batas inklusif)", () => {
      const pas = "b".repeat(160);
      expect(cuplikanTeks(pas)).toBe(pas);
    });

    it("maks khusus dihormati (override parameter)", () => {
      expect(cuplikanTeks("abcdef", 3)).toBe("ab…");
      expect(cuplikanTeks("abcdef", 6)).toBe("abcdef");
    });
  });
});
