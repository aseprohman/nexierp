/**
 * Unit spec valuasi murni (patch 04 — D-27/D-28) — AVCO math, konsumsi FIFO,
 * fallback lapisan kurang. Tanpa DB — domain murni.
 */
import {
  hitungRataRataBergerak,
  konsumsiLapisanFifo,
  nilaiPersatuanFifo,
  putus4,
} from "@/modules/inv/domain/valuasi";

describe("valuasi AVCO — hitungRataRataBergerak", () => {
  it("rata-rata bergerak standar: ((saldo×avg) + (qty×biaya)) / total", () => {
    // saldo 100 @ 3000 + masuk 100 @ 4000 → 3500.
    expect(hitungRataRataBergerak(100, 3000, 100, 4000)).toBe(3500);
  });

  it("saldo tidak seimbang dibobot benar", () => {
    // saldo 60 @ 10000 + masuk 40 @ 5000 → (600000 + 200000)/100 = 8000.
    expect(hitungRataRataBergerak(60, 10_000, 40, 5_000)).toBe(8000);
  });

  it("saldo kosong → biaya masuk langsung (avgLama diabaikan)", () => {
    expect(hitungRataRataBergerak(0, 3000, 50, 4_200)).toBe(4200);
  });

  it("pembulatan 4 desimal", () => {
    // (1×1 + 2×2)/3 = 1.666666... → 1.6667.
    expect(hitungRataRataBergerak(1, 1, 2, 2)).toBe(1.6667);
  });

  it("total qty nol → fallback biaya masuk", () => {
    expect(hitungRataRataBergerak(0, 0, 0, 5000)).toBe(5000);
  });
});

describe("valuasi FIFO — konsumsiLapisanFifo", () => {
  const lapisan = [
    { id: 1, sisa: 40, biaya: 25_000 }, // tertua
    { id: 2, sisa: 60, biaya: 30_000 },
    { id: 3, sisa: 10, biaya: 28_000 },
  ];

  it("keluar kecil → hanya lapisan tertua terpakai", () => {
    const hasil = konsumsiLapisanFifo(lapisan, 20);
    expect(hasil.pemakaian).toEqual([{ id: 1, qty: 20, biaya: 25_000 }]);
    expect(hasil.qtyTerlayani).toBe(20);
    expect(hasil.fallbackQty).toBe(0);
  });

  it("keluar melewati lapisan → beberapa lapisan terpakai urut lama dulu", () => {
    const hasil = konsumsiLapisanFifo(lapisan, 70);
    expect(hasil.pemakaian).toEqual([
      { id: 1, qty: 40, biaya: 25_000 },
      { id: 2, qty: 30, biaya: 30_000 },
    ]);
    expect(hasil.qtyTerlayani).toBe(70);
    expect(hasil.fallbackQty).toBe(0);
  });

  it("keluar lebih besar dari total lapisan → fallbackQty tercatat (bukan gagal)", () => {
    const hasil = konsumsiLapisanFifo(lapisan, 150);
    // Lapisan hanya 110 → 40 terlayani dari fallback.
    expect(hasil.qtyTerlayani).toBe(110);
    expect(hasil.fallbackQty).toBe(40);
    expect(hasil.pemakaian).toHaveLength(3);
  });

  it("lapisan kosong (data lama pra-patch) → seluruh qty fallback", () => {
    const hasil = konsumsiLapisanFifo([], 12);
    expect(hasil.pemakaian).toEqual([]);
    expect(hasil.qtyTerlayani).toBe(0);
    expect(hasil.fallbackQty).toBe(12);
  });

  it("lapisan sisa nol dilewati", () => {
    const hasil = konsumsiLapisanFifo(
      [
        { id: 1, sisa: 0, biaya: 10 },
        { id: 2, sisa: 5, biaya: 20 },
      ],
      4,
    );
    expect(hasil.pemakaian).toEqual([{ id: 2, qty: 4, biaya: 20 }]);
  });
});

describe("valuasi FIFO — nilaiPersatuanFifo", () => {
  it("nilai = Σ(qty×biaya lapisan) / qty selesai", () => {
    const hasil = konsumsiLapisanFifo(
      [
        { id: 1, sisa: 40, biaya: 25_000 },
        { id: 2, sisa: 60, biaya: 30_000 },
      ],
      70,
    );
    // (40×25000 + 30×30000)/70 = (1.000.000+900.000)/70 = 27142.8571…
    expect(nilaiPersatuanFifo(hasil, 70, 9999)).toBe(putus4(1_900_000 / 70));
  });

  it("fallback lapisan kurang memakai harga_biaya produk", () => {
    const hasil = konsumsiLapisanFifo([{ id: 1, sisa: 10, biaya: 1000 }], 15);
    // (10×1000 + 5×2000)/15 = 20000/15 = 1333.3333…
    expect(nilaiPersatuanFifo(hasil, 15, 2000)).toBe(putus4(20_000 / 15));
  });

  it("qty selesai nol → 0 (hindari pembagian nol)", () => {
    expect(nilaiPersatuanFifo({ pemakaian: [], fallbackQty: 0 }, 0, 1000)).toBe(0);
  });
});
