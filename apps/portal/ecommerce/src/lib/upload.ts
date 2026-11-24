/**
 * Unggah bukti transfer — media library CORE `POST /system/files` (base64
 * JSON, cap 8 MB; files.controller.ts). Return `fileId` numerik →
 * `buktiFileId` untuk POST /ecom/pesanan/:nomor/bukti-transfer.
 */

import { apiPost, ApiError } from "@/lib/api-client";

export const MAKS_BUKTI_BYTES = 8 * 1024 * 1024;

/** Baca File → dataUrl base64 (client). */
function bacaBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const hasil = String(reader.result ?? "");
      // dataUrl "data:image/png;base64,XXXX" → kirim XXXX saja.
      const idx = hasil.indexOf(",");
      resolve(idx >= 0 ? hasil.slice(idx + 1) : hasil);
    };
    reader.onerror = () => reject(new Error("Gagal membaca berkas."));
    reader.readAsDataURL(file);
  });
}

/** Unggah file bukti → id file core (buktiFileId). */
export async function unggahBuktiTransfer(file: File): Promise<number> {
  if (file.size > MAKS_BUKTI_BYTES) {
    throw new ApiError(400, "VAL-400", "Ukuran berkas melebihi 8 MB.");
  }
  const dataBase64 = await bacaBase64(file);
  const view = await apiPost<{
    id: string;
    fileId: number;
    fileName: string;
  }>("/system/files", {
    scope: "ecom-bukti-transfer",
    fileName: file.name,
    mimeType: file.type || "application/octet-stream",
    dataBase64,
  });
  return view.fileId;
}
