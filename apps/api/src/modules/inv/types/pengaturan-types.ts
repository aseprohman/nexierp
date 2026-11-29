// types/pengaturan-types — metadata konfigurasi fitur pengaturan modul inv (disalin VERBATIM dari pengaturan/pengaturan.service.ts; file sumber dibersihkan pada gelombang konsolidasi).
// Bukti kelayakan: satu-satunya dependensi DEFINISI_PARAM/OPSI_KOSAKATA adalah
// konstanta kosakata `@nexierp/schemas` (CFG_*_OPSI) + interface OpsiLabel —
// murni data/tipe, tanpa framework Nest, tanpa Drizzle, tanpa akses DB.
import {
  CFG_ATP_OPSI,
  CFG_APPROVAL_OPSI,
  CFG_BACKORDER_OPSI,
  CFG_KEDALUWARSA_OPSI,
  CFG_LANGKAH_OPSI,
  CFG_PELACAKAN_OPSI,
  CFG_REORDER_OPSI,
} from "@nexierp/schemas";

/** Bentuk satu opsi pilihan — nilai + label ramah UI. */
interface OpsiLabel {
  nilai: string;
  label: string;
}

/** Pertanyaan bisnis + opsi + valueType per param (§5.2 F03 — sumber UI). */
const DEFINISI_PARAM: Record<
  string,
  { pertanyaan: string; opsi: OpsiLabel[] | null; valueType: "string" | "number" | "boolean" | "json" }
> = {
  "CFG-INV-01": {
    pertanyaan: "Apakah produk wajib dilacak per lot/serial?",
    opsi: [
      { nilai: "NONAKTIF", label: "Nonaktif" },
      { nilai: "LOT_TERPILIH", label: "Lot untuk kategori terpilih" },
      { nilai: "WAJIB_TERPILIH", label: "Lot+serial wajib kategori terpilih" },
    ],
    valueType: "string",
  },
  "CFG-INV-02": {
    pertanyaan: "Apakah kedaluwarsa & FEFO diberlakukan?",
    opsi: [
      { nilai: "NONAKTIF", label: "Nonaktif" },
      { nilai: "PERINGATAN", label: "Aktif dengan peringatan" },
      { nilai: "BLOKIR", label: "Aktif + blokir keluar lot kedaluwarsa" },
    ],
    valueType: "string",
  },
  "CFG-INV-03": {
    pertanyaan: "Berapa langkah alur penerimaan?",
    opsi: CFG_LANGKAH_OPSI.map((v) => ({
      nilai: v,
      label: v === "1" ? "1 langkah (langsung stok)" : v === "2" ? "2 langkah (input → cek → stok)" : "3 langkah (input → cek → simpan → stok)",
    })),
    valueType: "string",
  },
  "CFG-INV-04": {
    pertanyaan: "Berapa langkah alur pengiriman?",
    opsi: CFG_LANGKAH_OPSI.map((v) => ({
      nilai: v,
      label: v === "1" ? "1 langkah (pick = kirim)" : v === "2" ? "2 langkah (pick → kirim)" : "3 langkah (pick → pack → kirim)",
    })),
    valueType: "string",
  },
  "CFG-INV-05": {
    pertanyaan: "Apa yang dilakukan saat qty keluar kurang dari diminta?",
    opsi: CFG_BACKORDER_OPSI.map((v) => ({
      nilai: v,
      label: v === "BACKORDER_OTOMATIS" ? "Buat backorder otomatis" : v === "TANYA_OPERATOR" ? "Tanya operator" : "Tanpa backorder (kurangi qty)",
    })),
    valueType: "string",
  },
  "CFG-INV-06": {
    pertanyaan: "Metode valuasi persediaan apa yang dipakai?",
    opsi: [
      { nilai: "STANDAR", label: "Standar" },
      { nilai: "AVCO", label: "AVCO (rata-rata bergerak)" },
      { nilai: "FIFO", label: "FIFO" },
    ],
    valueType: "string",
  },
  "CFG-INV-07": {
    pertanyaan: "Apakah valuasi perpetual atau periodik?",
    opsi: [
      { nilai: "PERPETUAL", label: "Perpetual (jurnal per gerakan via M16)" },
      { nilai: "PERIODIK", label: "Periodik (penyesuaian berkala ke ACC)" },
    ],
    valueType: "string",
  },
  "CFG-INV-08": {
    pertanyaan: "Apakah penyesuaian & scrap wajib persetujuan?",
    opsi: CFG_APPROVAL_OPSI.map((v) => ({
      nilai: v,
      label: v === "TANPA_APPROVAL" ? "Tanpa approval" : v === "DI_ATAS_AMBANG" ? "Hanya di atas ambang" : "Semua wajib approval",
    })),
    valueType: "string",
  },
  "CFG-INV-09": {
    pertanyaan: "Berapa ambang (qty & nilai) penyesuaian sebelum wajib persetujuan?",
    opsi: null,
    valueType: "json",
  },
  "CFG-INV-10": {
    pertanyaan: "Kapan aturan reorder terpicu ke pembelian?",
    opsi: CFG_REORDER_OPSI.map((v) => ({
      nilai: v,
      label: v === "MANUAL_HARIAN" ? "Review manual harian" : "Otomatis saat stok < min",
    })),
    valueType: "string",
  },
  "CFG-INV-12": {
    pertanyaan: "Berapa hari sebelum kedaluwarsa sistem memberi peringatan FEFO?",
    opsi: null,
    valueType: "number",
  },
  "CFG-INV-13": {
    pertanyaan: "Bagaimana ketersediaan (ATP) dihitung untuk kanal online?",
    opsi: CFG_ATP_OPSI.map((v) => ({
      nilai: v,
      label: v === "ON_HAND" ? "Qty fisik on-hand" : v === "ATP_KETAT" ? "On-hand − keluar terjadwal (ATP ketat)" : "ATP ketat + buffer",
    })),
    valueType: "string",
  },
};

/** Peta opsi kosakata → CFG (untuk validasi silang di get — dokumentasi). */
const OPSI_KOSAKATA = {
  "CFG-INV-01": CFG_PELACAKAN_OPSI,
  "CFG-INV-02": CFG_KEDALUWARSA_OPSI,
  "CFG-INV-10": CFG_REORDER_OPSI,
};

export type { OpsiLabel };
export { DEFINISI_PARAM, OPSI_KOSAKATA };
