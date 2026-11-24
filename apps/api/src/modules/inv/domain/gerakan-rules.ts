// Sumber asli: apps/api/src/modules/inv/operasi/gerakan.service.ts (gelombang 1 refactor domain inv — konstanta domain; file sumber dihapus pada gelombang belakangan).
import type { JenisGerakan, StatusGerakan } from "@nexierp/schemas";

/** Prefix penomoran per jenis gerakan (INV-BR01). */
export const PREFIX_JENIS: Record<JenisGerakan, string> = {
  PENERIMAAN: "RCV/{MMyy}",
  PENGIRIMAN: "DLV/{MMyy}",
  TRANSFER_INTERNAL: "TRF/{MMyy}",
  PRODUKSI: "PRD/{MMyy}",
  SCRAP: "SCR/{MMyy}",
  PENYESUAIAN: "ADJ/{MMyy}",
};

/** Status dokumen yang masih boleh dikonfirmasi/dibatalkan. */
export const STATUS_TERBUKA: StatusGerakan[] = ["DRAFT", "MENUNGGU_STOK", "TERJADWAL", "SEBAGIAN"];

/** Jenis arah keluar/pindah — penerima reservasi & backorder (D-25/D-29). */
export const JENIS_KELUAR_PINDAH: JenisGerakan[] = [
  "PENGIRIMAN",
  "TRANSFER_INTERNAL",
  "SCRAP",
  "PRODUKSI",
];
