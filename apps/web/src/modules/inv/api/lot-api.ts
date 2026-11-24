/**
 * API referensi LOT & SERIAL — daftar lot AKTIF produk (pelacakan lot,
 * FEFO & kedaluwarsa).
 *
 * Sisa slim dari fitur lot yang dipangkas: hanya `fetchLot` yang masih
 * dipakai fitur GERAKAN (baris dokumen mutasi utk produk terlacak).
 * Util wire satu sumber dari akar modul inv.
 */
import { apiRequest } from "@/lib/api-client";
import { toPage, qs } from "@/modules/inv/api";
import type { LotSerialView } from "@nexierp/schemas";

export function fetchLot(
  params: {
    idProduk?: number | null;
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
    sort?: string;
  } = {},
) {
  return apiRequest<LotSerialView[]>(`/inventory/master/lot${qs({ ...params })}`).then(
    toPage,
  );
}
