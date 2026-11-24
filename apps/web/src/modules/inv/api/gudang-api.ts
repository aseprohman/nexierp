/**
 * API referensi GUDANG & LOKASI stok — data referensi kecil untuk opsi
 * combobox (`useGudangOptions`/`useLokasiOptions` di hooks akar modul,
 * dipakai picker lokasi fitur gerakan/stok).
 *
 * Sisa slim dari fitur gudang yang dipangkas (UI: lokasi = tab halaman
 * Gudang — halaman tersebut tidak ada lagi). Util wire satu sumber dari
 * akar modul inv.
 */
import { apiRequest } from "@/lib/api-client";
import { toPage, qs, type MasterListParams } from "@/modules/inv/api";
import type { GudangView, LokasiStokView } from "@nexierp/schemas";

export function fetchGudang(params: MasterListParams = {}) {
  return apiRequest<GudangView[]>(
    `/inventory/master/gudang${qs({ ...params })}`,
  ).then(toPage);
}

export function fetchLokasi(params: MasterListParams = {}) {
  return apiRequest<LokasiStokView[]>(
    `/inventory/master/lokasi${qs({ ...params })}`,
  ).then(toPage);
}
