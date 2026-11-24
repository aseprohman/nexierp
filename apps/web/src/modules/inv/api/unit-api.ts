/**
 * API referensi SATUAN (unit ukur) — data referensi kecil untuk opsi
 * combobox (`useUnitOptions` di hooks akar modul, dipakai form dokumen
 * mutasi fitur gerakan).
 *
 * Sisa slim dari fitur unit yang dipangkas (list + konversi satuan tidak
 * ada lagi). Util wire satu sumber dari akar modul inv.
 */
import { apiRequest } from "@/lib/api-client";
import { toPage, qs, type MasterListParams } from "@/modules/inv/api";
import type { UnitUkurView } from "@nexierp/schemas";

export function fetchUnit(params: MasterListParams = {}) {
  return apiRequest<UnitUkurView[]>(
    `/inventory/master/unit${qs({ ...params })}`,
  ).then(toPage);
}
