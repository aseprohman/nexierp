/**
 * Helper alokasi biaya (landed cost) — L0 core packages, LINTAS MODUL.
 *
 * Dipakai inv (penyesuaian/landed riwayat) & purchasing (landed per item PO)
 * — dinaikkan dari inv/tipe.ts, patch ddl/90 refactor 2026-11-25 (bukti
 * pemakai ≥2 modul → lapisan core). inv/tipe.ts me-re-ekspor simbol ini agar
 * semua pemakai inv tetap kompilasi tanpa diubah; purchasing mengonsumsi via
 * barrel `@nexierp/schemas`.
 *
 * Fungsi MURNI domain — tanpa I/O; dipakai web & api. Hanya SATU versi
 * perhitungan (guard satu sumber G12).
 */

/**
 * Dasar alokasi — union kosakata bersama: identik nilai enum PG
 * `enum_dasar_alokasi` (inv, CFG-INV-11) & `pur_dasar_alokasi` (purchasing,
 * CFG-PUR-12). Tipe lokal non-ekspor — kosakata tetap milik masing-masing
 * modul (DASAR_ALOKASI / PUR_DASAR_ALOKASI) agar barrel root bebas konflik.
 */
type DasarAlokasi = "NILAI" | "QTY" | "BERAT" | "VOLUME";

/**
 * Bobot alokasi landed cost per baris (INV-F11, CFG-INV-11; PUR F10,
 * CFG-PUR-12).
 * NILAI → nilai gerakan/baris; QTY → qty; BERAT/VOLUME → atribut produk
 * (NULL menunggu Q-02 → dipakai 0 = tidak kebagian; divalidasi app).
 * Returns bobot mentah per baris — porsi = bobot/Σbobot × total_biaya.
 */
export function hitungBobotAlokasi(
  dasar: DasarAlokasi,
  baris: readonly { nilai: number; qty: number; berat: number | null; volume: number | null }[],
): number[] {
  return baris.map((b) => {
    switch (dasar) {
      case "NILAI":
        return Math.max(0, b.nilai);
      case "QTY":
        return Math.max(0, b.qty);
      case "BERAT":
        return Math.max(0, b.berat ?? 0);
      case "VOLUME":
        return Math.max(0, b.volume ?? 0);
    }
  });
}

/** Bagi porsi alokasi — sisa pembulatan ditaruhkan ke baris berbobot terbesar. */
export function bagiAlokasi(totalBiaya: number, bobot: readonly number[]): number[] {
  const total = bobot.reduce((a, b) => a + b, 0);
  if (total <= 0 || bobot.length === 0) return bobot.map(() => 0);
  const mentah = bobot.map((b) => (b / total) * totalBiaya);
  const dibulatkan = mentah.map((v) => Math.round(v * 100) / 100);
  const selisih = Math.round((totalBiaya - dibulatkan.reduce((a, b) => a + b, 0)) * 100) / 100;
  if (selisih !== 0) {
    // Indeks baris berBOBOT terbesar (dicari di array bobot — bukan di
    // porsi terpembulat; indexOf salah array = sisa hilang ke indeks -1,
    // Σ porsi ≠ totalBiaya — ditemukan spec purchasing ddl/90 2026-11-25).
    const terbesar = bobot.indexOf(Math.max(...bobot));
    dibulatkan[terbesar] = Math.round((dibulatkan[terbesar] + selisih) * 100) / 100;
  }
  return dibulatkan;
}
