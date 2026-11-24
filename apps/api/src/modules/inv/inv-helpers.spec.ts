/**
 * Spec unit helper murni modul INV — helper domain SATU SUMBER di
 * `@nexierp/schemas` (inv/tipe.ts) + pemakaian nyata di service INV.
 *
 * Yang diuji: perilaku helper paket yang jadi dasar logika backend INV
 * (hitungSelisih, susunKunciKombinasi D-19, lewatiAmbangApproval CFG-INV-08/09,
 * hitungBobotAlokasi/bagiAlokasi landed CFG-INV-11, hitungQtySaranReorder A-03,
 * bandingkanFefo CFG-INV-02) — dipakai PenyesuaianService, LandedService,
 * LaporanService, GerakanService.
 */
import {
  bandingkanFefo,
  bagiAlokasi,
  hitungBobotAlokasi,
  hitungQtySaranReorder,
  hitungSelisih,
  lewatiAmbangApproval,
  susunKunciKombinasi,
} from "@nexierp/schemas";

describe("INV — helper domain (paket schemas, dipakai backend INV)", () => {
  describe("hitungSelisih (qty_selisih penyesuaian dihitung app saat simpan)", () => {
    it("hitung = sistem → selisih 0 (tanpa gerakan)", () => {
      expect(hitungSelisih(100, 100)).toBe(0);
    });
    it("hitung < sistem → minus (gerakan keluar ke lokasi penyesuaian)", () => {
      expect(hitungSelisih(150, 138)).toBe(-12);
    });
    it("hitung > sistem → plus (gerakan masuk dari lokasi penyesuaian)", () => {
      expect(hitungSelisih(300, 312)).toBe(12);
    });
  });

  describe("susunKunciKombinasi (D-19 — kunci kanonik urut alfabetis atribut)", () => {
    it("urut atribut walau input acak (alfabetis: UKURAN < WARNA)", () => {
      expect(susunKunciKombinasi([["WARNA", "Hitam"], ["UKURAN", "M"]])).toBe(
        "UKURAN:M|WARNA:Hitam",
      );
    });
    it("deterministik — urutan input tidak mengubah hasil", () => {
      const a = susunKunciKombinasi([["WARNA", "Putih"], ["UKURAN", "L"]]);
      const b = susunKunciKombinasi([["UKURAN", "L"], ["WARNA", "Putih"]]);
      expect(a).toBe(b);
      expect(a).toBe("UKURAN:L|WARNA:Putih");
    });
  });

  describe("lewatiAmbangApproval (CFG-INV-08/09 — gerbang MENUNGGU_PERSETUJUAN)", () => {
    const baris = [{ qtySelisih: 12, nilaiSelisih: 144_000 }];
    it("SEMUA → selalu perlu approval", () => {
      expect(lewatiAmbangApproval("SEMUA", [{ qtySelisih: 1, nilaiSelisih: 1 }], 10, 1_000_000)).toBe(true);
    });
    it("TANPA_APPROVAL → tidak pernah", () => {
      expect(lewatiAmbangApproval("TANPA_APPROVAL", baris, 10, 1_000_000)).toBe(false);
    });
    it("DI_ATAS_AMBANG — qty 12 > 10 → lewat (potret seed ADJ/0926/0003)", () => {
      expect(lewatiAmbangApproval("DI_ATAS_AMBANG", baris, 10, 1_000_000)).toBe(true);
    });
    it("DI_ATAS_AMBANG — di bawah kedua ambang → tidak lewat", () => {
      expect(
        lewatiAmbangApproval("DI_ATAS_AMBANG", [{ qtySelisih: 5, nilaiSelisih: 60_000 }], 10, 1_000_000),
      ).toBe(false);
    });
    it("DI_ATAS_AMBANG — ambang NULL keduanya → tidak lewat", () => {
      expect(lewatiAmbangApproval("DI_ATAS_AMBANG", baris, null, null)).toBe(false);
    });
  });

  describe("landed cost — hitungBobotAlokasi + bagiAlokasi (CFG-INV-11)", () => {
    it("bobot NILAI = nilai gerakan; QTY = qty; BERAT/VOLUME NULL → 0 (D-15)", () => {
      const baris = [
        { nilai: 1_440_000, qty: 480, berat: null, volume: null },
        { nilai: 840_000, qty: 240, berat: 1200, volume: 2400 },
      ];
      expect(hitungBobotAlokasi("NILAI", baris)).toEqual([1_440_000, 840_000]);
      expect(hitungBobotAlokasi("QTY", baris)).toEqual([480, 240]);
      expect(hitungBobotAlokasi("BERAT", baris)).toEqual([0, 1200]);
      expect(hitungBobotAlokasi("VOLUME", baris)).toEqual([0, 2400]);
    });
    it("bagiAlokasi — porsi jumlah PERSIS total_biaya (potret seed LC 228.000)", () => {
      const porsi = bagiAlokasi(228_000, [1_440_000, 840_000]);
      const jumlah = Math.round(porsi.reduce((a, b) => a + b, 0) * 100) / 100;
      expect(jumlah).toBe(228_000);
      // Porsi terbesar menyerap sisa pembulatan — proporsional nilai.
      expect(porsi[0]).toBeGreaterThan(porsi[1]);
    });
    it("bagiAlokasi — bobot total 0 → semua porsi 0 (tanpa crash)", () => {
      expect(bagiAlokasi(100_000, [0, 0])).toEqual([0, 0]);
    });
  });

  describe("reorder & FEFO", () => {
    it("qty saran = maks − efektif (A-03 v2); maks NULL → pakai min", () => {
      expect(hitungQtySaranReorder(100, 300, 80)).toBe(220); // potret BRG-0018
      expect(hitungQtySaranReorder(200, null, 150)).toBe(50); // potret BHN-0007
      expect(hitungQtySaranReorder(100, 300, 350)).toBe(0); // cukup → 0
    });
    it("FEFO — kedaluwarsa terdekat dulu, NULL terakhir (CFG-INV-02)", () => {
      const lots = [
        { tanggalKedaluwarsa: null },
        { tanggalKedaluwarsa: "2026-11-10" },
        { tanggalKedaluwarsa: "2026-11-05" },
      ];
      const urut = [...lots].sort(bandingkanFefo);
      expect(urut.map((l) => l.tanggalKedaluwarsa)).toEqual([
        "2026-11-05",
        "2026-11-10",
        null,
      ]);
    });
  });
});
