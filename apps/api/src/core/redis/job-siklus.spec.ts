/**
 * Spec unit murni JobSiklusBullMQ (tanpa Redis/Nest DI) — bagian yang bisa
 * diuji deterministik: pemilihan `every` scheduler. Semantik kontrak pola
 * baku: interval 0/negatif = job mati → tick dorman 60 dtk (bukan 0 —
 * BullMQ menolak every<=0 dan config mati harus tetap ter-tick agar job
 * hidup lagi saat config > 0); interval sangat kecil dilantai 1 dtk (anti
 * siklus tak-wajar dari config rusak); interval normal diteruskan apa adanya.
 */
import { INTERVAL_MINIMAL_MS, TICK_MATI_MS, pilihEveryMs } from "@/core/redis/job-siklus";

describe("core/redis — pilihEveryMs (pola baku job BullMQ)", () => {
  it("interval 0 (job mati) → tick dorman TICK_MATI_MS", () => {
    expect(pilihEveryMs(0)).toBe(TICK_MATI_MS);
  });

  it("interval negatif dianggap mati → TICK_MATI_MS", () => {
    expect(pilihEveryMs(-1)).toBe(TICK_MATI_MS);
  });

  it("interval di bawah lantai → INTERVAL_MINIMAL_MS (anti config rusak)", () => {
    expect(pilihEveryMs(50)).toBe(INTERVAL_MINIMAL_MS);
  });

  it("interval normal diteruskan apa adanya", () => {
    expect(pilihEveryMs(15_000)).toBe(15_000);
    expect(pilihEveryMs(21_600_000)).toBe(21_600_000);
  });
});
