/**
 * Kosakata domain modul INVENTORY — persis DDL `ddl/02-inventory.sql` +
 * `ddl/03-inventory-varian.sql` + dokumen `docs/analisa-modul-inv-v2.md`
 * (§4.2 peta status) + kartu `docs/arsitektur-database-core-inv.md`.
 *
 * URUTAN & EJAAN enum = persis `CREATE TYPE enum_*` di DDL — dilarang
 * menambah/mengubah di sini tanpa patch DDL idempoten.
 *
 * Helper murni domain (dipakai web & api) — parser/derivasi angka hanya SATU
 * versi: di paket ini (guard satu sumber G12).
 */

/* ------------------------------------------------------------------ */
/* Enum — persis DDL                                                   */
/* ------------------------------------------------------------------ */

/** enum_status_aktif (01-core.sql, dipakai tabel master INV). */
export const STATUS_AKTIF = ["AKTIF", "NONAKTIF"] as const;
export type StatusAktif = (typeof STATUS_AKTIF)[number];

/** enum_tipe_produk. */
export const TIPE_PRODUK = ["BARANG", "JASA", "BAHAN"] as const;
export type TipeProduk = (typeof TIPE_PRODUK)[number];

/** enum_pelacakan. */
export const PELACAKAN = ["TANPA", "LOT", "SERIAL"] as const;
export type Pelacakan = (typeof PELACAKAN)[number];

/** enum_metode_valuasi (CFG-INV-06). */
export const METODE_VALUASI = ["STANDAR", "AVCO", "FIFO"] as const;
export type MetodeValuasi = (typeof METODE_VALUASI)[number];

/** enum_sistem_valuasi (CFG-INV-07). */
export const SISTEM_VALUASI = ["PERPETUAL", "PERIODIK"] as const;
export type SistemValuasi = (typeof SISTEM_VALUASI)[number];

/** enum_jenis_lokasi. */
export const JENIS_LOKASI = [
  "INTERNAL",
  "VENDOR",
  "CUSTOMER",
  "PRODUKSI",
  "SCRAP",
] as const;
export type JenisLokasi = (typeof JENIS_LOKASI)[number];

/** enum_jenis_gerakan — D-14: RETUR ditambah belakangan via ALTER TYPE. */
export const JENIS_GERAKAN = [
  "PENERIMAAN",
  "PENGIRIMAN",
  "TRANSFER_INTERNAL",
  "PRODUKSI",
  "SCRAP",
  "PENYESUAIAN",
] as const;
export type JenisGerakan = (typeof JENIS_GERAKAN)[number];

/** enum_status_gerakan — persis §4.2 blueprint v2. */
export const STATUS_GERAKAN = [
  "DRAFT",
  "MENUNGGU_STOK",
  "TERJADWAL",
  "SEBAGIAN",
  "SELESAI",
  "BATAL",
] as const;
export type StatusGerakan = (typeof STATUS_GERAKAN)[number];

/** enum_status_lot_serial. */
export const STATUS_LOT_SERIAL = ["AKTIF", "KEDALUWARSA", "HABIS"] as const;
export type StatusLotSerial = (typeof STATUS_LOT_SERIAL)[number];

/** enum_jenis_penyesuaian. */
export const JENIS_PENYESUAIAN = ["PENYESUAIAN", "CYCLE_COUNT", "SCRAP"] as const;
export type JenisPenyesuaian = (typeof JENIS_PENYESUAIAN)[number];

/** enum_status_penyesuaian — persis §4.2. */
export const STATUS_PENYESUAIAN = [
  "DRAFT",
  "MENUNGGU_PERSETUJUAN",
  "DISETUJUI",
  "DITOLAK",
  "DIBATALKAN",
] as const;

/** enum_status_mutasi (patch 07) — lifecycle dokumen mutasi barang. */
export const STATUS_MUTASI = [
  "DRAFT",
  "MENUNGGU_PERSETUJUAN",
  "DISETUJUI",
  "DITOLAK",
  "DIBATALKAN",
  "SELESAI",
] as const;
export type StatusMutasi = (typeof STATUS_MUTASI)[number];

export const LABEL_STATUS_MUTASI: Record<StatusMutasi, string> = {
  DRAFT: "Draft",
  MENUNGGU_PERSETUJUAN: "Menunggu Persetujuan",
  DISETUJUI: "Disetujui",
  DITOLAK: "Ditolak",
  DIBATALKAN: "Dibatalkan",
  SELESAI: "Selesai",
};
export type StatusPenyesuaian = (typeof STATUS_PENYESUAIAN)[number];

/** enum_status_landed. */
export const STATUS_LANDED = ["DITERIMA", "DIALOKASIKAN", "DITUNDA", "DIBATALKAN"] as const;
export type StatusLanded = (typeof STATUS_LANDED)[number];

/** enum_dasar_alokasi (CFG-INV-11; BERAT/VOLUME menunggu Q-02/D-15). */
export const DASAR_ALOKASI = ["NILAI", "QTY", "BERAT", "VOLUME"] as const;
export type DasarAlokasi = (typeof DASAR_ALOKASI)[number];

/** enum_tipe_atribut (patch 03 varian). */
export const TIPE_ATRIBUT = ["PILIHAN", "BEBAS"] as const;
export type TipeAtribut = (typeof TIPE_ATRIBUT)[number];

/** enum_status_reservasi (patch 04 — reservasi per picking). */
export const STATUS_RESERVASI = ["TIDAK", "TERRESERVASI"] as const;
export type StatusReservasi = (typeof STATUS_RESERVASI)[number];

/** enum_frekuensi_hitung (patch 04 — jadwal cycle count). */
export const FREKUENSI_HITUNG = ["HARIAN", "MINGGUAN", "BULANAN", "TRIWULAN"] as const;
export type FrekuensiHitung = (typeof FREKUENSI_HITUNG)[number];

/** Label frekuensi jadwal (dipakai UI & wire — satu sumber; eks salinan
 *  lokal inv web, temuan audit satu sumber G9). */
export const LABEL_FREKUENSI: Record<FrekuensiHitung, string> = {
  HARIAN: "Harian",
  MINGGUAN: "Mingguan",
  BULANAN: "Bulanan",
  TRIWULAN: "Triwulan",
};

/* ------------------------------------------------------------------ */
/* Konstanta kebijakan (dari dokumen analisa, dipakai UI & API)        */
/* ------------------------------------------------------------------ */

/** Label ramah UI per kosakata status — sumber tunggal badge/tabel. */
export const LABEL_STATUS_GERAKAN: Record<StatusGerakan, string> = {
  DRAFT: "Draft",
  MENUNGGU_STOK: "Menunggu Stok",
  TERJADWAL: "Terjadwal",
  SEBAGIAN: "Sebagian",
  SELESAI: "Selesai",
  BATAL: "Batal",
};

export const LABEL_STATUS_PENYESUAIAN: Record<StatusPenyesuaian, string> = {
  DRAFT: "Draft",
  MENUNGGU_PERSETUJUAN: "Menunggu Persetujuan",
  DISETUJUI: "Disetujui",
  DITOLAK: "Ditolak",
  DIBATALKAN: "Dibatalkan",
};

export const LABEL_JENIS_GERAKAN: Record<JenisGerakan, string> = {
  PENERIMAAN: "Penerimaan",
  PENGIRIMAN: "Pengiriman",
  TRANSFER_INTERNAL: "Transfer Internal",
  PRODUKSI: "Produksi",
  SCRAP: "Scrap",
  PENYESUAIAN: "Penyesuaian",
};

export const LABEL_JENIS_LOKASI: Record<JenisLokasi, string> = {
  INTERNAL: "Internal",
  VENDOR: "Vendor",
  CUSTOMER: "Customer",
  PRODUKSI: "Produksi",
  SCRAP: "Scrap",
};

export const LABEL_TIPE_PRODUK: Record<TipeProduk, string> = {
  BARANG: "Barang",
  JASA: "Jasa",
  BAHAN: "Bahan",
};

export const LABEL_METODE_VALUASI: Record<MetodeValuasi, string> = {
  STANDAR: "Standar",
  AVCO: "AVCO (rata-rata bergerak)",
  FIFO: "FIFO",
};

/** Lokasi virtual non-INTERNAL — hanya SATU per jenis per pemakaian (INV-F02). */
export const JENIS_LOKASI_VIRTUAL: readonly JenisLokasi[] = [
  "VENDOR",
  "CUSTOMER",
  "PRODUKSI",
  "SCRAP",
];

/** Jenis gerakan masuk (stok bertambah di tujuan). */
export const JENIS_GERAKAN_MASUK: readonly JenisGerakan[] = [
  "PENERIMAAN",
  "PENYESUAIAN",
];

/**
 * Arah stok per jenis gerakan — dasar recompute saldo & validasi lokasi:
 * - "masuk"  : sumber=lokasi virtual, tujuan=INTERNAL;
 * - "keluar" : sumber=INTERNAL, tujuan=lokasi virtual;
 * - "pindah" : INTERNAL → INTERNAL (transfer);
 * - "penyesuaian" : ke/dari lokasi penyesuaian (plus/minus sesuai selisih).
 */
export type ArahGerakan = "masuk" | "keluar" | "pindah" | "penyesuaian";

export const ARAH_GERAKAN: Record<JenisGerakan, ArahGerakan> = {
  PENERIMAAN: "masuk",
  PENGIRIMAN: "keluar",
  TRANSFER_INTERNAL: "pindah",
  PRODUKSI: "keluar",
  SCRAP: "keluar",
  PENYESUAIAN: "penyesuaian",
};

/** Pasangan lokasi sah per arah — INV-BR03 (validasi app di samping CHECK DB). */
export const PASANGAN_LOKASI_SAH: Record<ArahGerakan, [JenisLokasi, JenisLokasi][]> = {
  masuk: [["VENDOR", "INTERNAL"], ["PRODUKSI", "INTERNAL"], ["SCRAP", "INTERNAL"]],
  keluar: [["INTERNAL", "CUSTOMER"], ["INTERNAL", "VENDOR"], ["INTERNAL", "PRODUKSI"], ["INTERNAL", "SCRAP"]],
  pindah: [["INTERNAL", "INTERNAL"]],
  penyesuaian: [["INTERNAL", "INTERNAL"]],
};

/** Kode error berkode modul INV (STD-10) — problem+json `code`. */
export const KODE_ERROR_INV = {
  NOMOR_TIDAK_TERSAMPAH: "INV-001",
  HAPUS_DIBLOKIR: "INV-002",
  GERAKAN_TIDAK_SAH: "INV-003",
  SOD_DILANGGAR: "INV-004",
  ALASAN_WAJIB: "INV-005",
  KONFIGURASI_TIDAK_SAH: "INV-006",
  LOT_WAJIB: "INV-007",
  LOT_KEDALUWARSA: "INV-008",
  SERIAL_SUDAH_TERPAKAI: "INV-009",
  SALDO_TIDAK_CUKUP: "INV-010",
  KATEGORI_SUDAH_BERMUTASI: "INV-011",
  GERAKAN_FINAL: "INV-012",
  KEPUTUSAN_BACKORDER_WAJIB: "INV-013",
  LOKASI_MASIH_BERISI: "INV-014",
  BARCODE_TIDAK_COCOK: "INV-015",
  KOMBINASI_TIDAK_LENGKAP: "INV-016",
  VERSI_BENTROK: "INV-017",
  TIDAK_DITEMUKAN: "INV-018",
  LANGKAH_BELUM_SELESAI: "INV-019",
  JENIS_OPERASI_TIDAK_SAH: "INV-020",
  LOKASI_TIDAK_DIIZINKAN: "INV-021",
  // Mutasi penerimaan dari GR PUR (patch 59) — GR tidak memenuhi syarat
  // generate (bukan DITERIMA / sudah dimutasi / semua baris TOLAK).
  GR_TIDAK_ELIGIBEL: "INV-022",
} as const;
export type KodeErrorInv = (typeof KODE_ERROR_INV)[keyof typeof KODE_ERROR_INV];

/** Kunci param CFG-INV (registry core_module_configs, modul `inventory`). */
export const CFG_INV_PARAMS = [
  "CFG-INV-01",
  "CFG-INV-02",
  "CFG-INV-03",
  "CFG-INV-04",
  "CFG-INV-05",
  "CFG-INV-06",
  "CFG-INV-07",
  "CFG-INV-08",
  "CFG-INV-09",
  "CFG-INV-10",
  "CFG-INV-11",
  "CFG-INV-12",
  "CFG-INV-13",
] as const;
export type CfgInvParam = (typeof CFG_INV_PARAMS)[number];

/* ------------------------------------------------------------------ */
/* Helper murni domain — SATU versi (dipakai FE & BE)                  */
/* ------------------------------------------------------------------ */

/** Selisih hitung fisik vs sistem — qty_selisih dihitung app saat simpan (DDL). */
export function hitungSelisih(qtySistem: number, qtyHitung: number): number {
  return qtyHitung - qtySistem;
}

/**
 * Kunci kombinasi kanonik varian — D-19: urut alfabetis `atribut:nilai|…`.
 * Input: pasangan [kodeAtribut, nilai]. Output: `WARNA:Merah|UKURAN:XL`.
 */
export function susunKunciKombinasi(pasangan: readonly [string, string][]): string {
  return [...pasangan]
    .map(([a, n]) => [a.trim().toUpperCase(), n.trim()] as [string, string])
    .sort((x, y) => (x[0] === y[0] ? x[1].localeCompare(y[1]) : x[0].localeCompare(y[0])))
    .map(([a, n]) => `${a}:${n}`)
    .join("|");
}

/** Status gerakan efektif dari progres qty — §4.2 (DRAFT ditentukan pembuat). */
export function statusDariProgres(
  statusSaatIni: StatusGerakan,
  qtySelesai: number,
  qtyDiminta: number,
): StatusGerakan {
  if (qtySelesai <= 0) return statusSaatIni;
  if (qtySelesai >= qtyDiminta) return "SELESAI";
  return "SEBAGIAN";
}

/**
 * Gerakan butuh keputusan backorder saat difinalisasi kurang? (INV-BR09)
 * CFG-INV-05: "TANYA_OPERATOR" wajib keputusan; "BACKORDER_OTOMATIS" dan
 * "TANPA_BACKORDER" bisa difinalisasi langsung.
 */
export function butuhKeputusanBackorder(cfgInv05: string, qtySelesai: number, qtyDiminta: number): boolean {
  return cfgInv05 === "TANYA_OPERATOR" && qtySelesai < qtyDiminta;
}

/** Qty saran reorder = maks − saldo efektif (A-03 v2, INV-F09). */
export function hitungQtySaranReorder(stokMinimum: number, stokMaksimum: number | null, saldoEfektif: number): number {
  const maks = stokMaksimum ?? stokMinimum;
  return Math.max(0, maks - saldoEfektif);
}

/**
 * Bobot alokasi landed cost per baris (INV-F11, CFG-INV-11).
 * NILAI → nilai gerakan; QTY → qty diminta; BERAT/VOLUME → atribut produk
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
    const terbesar = dibulatkan.indexOf(Math.max(...bobot));
    dibulatkan[terbesar] = Math.round((dibulatkan[terbesar] + selisih) * 100) / 100;
  }
  return dibulatkan;
}

/** Bandingkan lot FEFO — kedaluwarsa terdekat dulu, NULL terakhir (INV-BR08). */
export function bandingkanFefo(
  a: { tanggalKedaluwarsa: string | null },
  b: { tanggalKedaluwarsa: string | null },
): number {
  if (a.tanggalKedaluwarsa === b.tanggalKedaluwarsa) return 0;
  if (a.tanggalKedaluwarsa === null) return 1;
  if (b.tanggalKedaluwarsa === null) return -1;
  return a.tanggalKedaluwarsa.localeCompare(b.tanggalKedaluwarsa);
}

/**
 * Penyesuaian melewati ambang approval? (CFG-INV-08/09, INV-BR04)
 * mode "TANPA_APPROVAL" → tidak; "SEMUA" → selalu; "DI_ATAS_AMBANG" →
 * ada baris dengan |selisih| > ambangQty ATAU |nilai| > ambangNilai.
 */
export function lewatiAmbangApproval(
  mode: "TANPA_APPROVAL" | "DI_ATAS_AMBANG" | "SEMUA",
  baris: readonly { qtySelisih: number; nilaiSelisih: number }[],
  ambangQty: number | null,
  ambangNilai: number | null,
): boolean {
  if (mode === "SEMUA") return true;
  if (mode === "TANPA_APPROVAL") return false;
  return baris.some(
    (b) =>
      (ambangQty !== null && Math.abs(b.qtySelisih) > ambangQty) ||
      (ambangNilai !== null && Math.abs(b.nilaiSelisih) > ambangNilai),
  );
}

