/**
 * Spec unit murni modul ECOM — aturan BERAT checkout (D-09) di
 * `domain/hitung-rules.ts`: fallback 1000 g/unit master NULL + penjumlahan
 * SATU SUMBER (`totalBeratGramItems`) yang kini dipakai bersama oleh
 * pratinjau ongkir (ongkir.service) & checkout final (checkout.service).
 *
 * Regresi refactor 2026-11-19: pratinjau opsi ongkir langkah-2 harus pakai
 * basis berat yang SAMA dengan harga final (inv_produk.berat_gram × qty),
 * bukan estimasi tetap per item.
 *
 * Tanpa DB / Nest — pola `fnb-helpers.spec.ts`.
 */

import { beratItem, totalBeratGramItems } from "@/modules/ecom/domain/hitung-rules";

describe("ecom berat checkout (D-09)", () => {
  it("beratItem — master ada: berat × qty persis", () => {
    expect(beratItem(190, 3)).toBe(570);
    expect(beratItem(5500, 1)).toBe(5500);
  });

  it("beratItem — master NULL: fallback 1000 g/unit", () => {
    expect(beratItem(null, 2)).toBe(2000);
    expect(beratItem(0, 2)).toBe(0); // master eksplisit 0 g = nol (barang digital)
  });

  it("totalBeratGramItems — campuran berat asli & NULL memakai fallback per baris", () => {
    expect(
      totalBeratGramItems([
        { beratGram: 190, qty: 2 }, // kaos 190 g × 2
        { beratGram: 5500, qty: 1 }, // TV 5,5 kg — bukan 1000 g estimasi lama
        { beratGram: null, qty: 3 }, // tanpa master → 1000 × 3
      ]),
    ).toBe(380 + 5500 + 3000);
  });

  it("totalBeratGramItems — keranjang kosong = 0 (caller memutuskan fallback)", () => {
    expect(totalBeratGramItems([])).toBe(0);
  });
});
