/**
 * API fitur GERAKAN STOK — worklist mutasi barang (RCV/DLV/TRF/SCR,
 * INV-BR01) + dokumen mutasi (patch 07) + generate mutasi dari GR PUR
 * (patch 59).
 * Jalur HTTP fitur; util wire & query key satu sumber dari akar modul inv.
 */
import { apiData, apiRequest } from "@/lib/api-client";
import { toPage, qs, type MasterListParams } from "@/modules/inv/api";
import type {
  LotSerialView,
  GerakanBatal,
  GerakanCreate,
  GerakanKonfirmasi,
  GerakanStokView,
  GrEligibleView,
  MutasiAjukan,
  MutasiBatal,
  MutasiDariGr,
  MutasiDokumenCreate,
  MutasiDokumenUpdate,
  MutasiDokumenView,
  MutasiKeputusan,
} from "@nexierp/schemas";

/* ------------------------------------------------------------------ */
/* Operasi — gerakan stok                                              */
/* ------------------------------------------------------------------ */

export interface GerakanListParams {
  jenis?: string;
  status?: string;
  idProduk?: number | null;
  idGudang?: number | null;
  search?: string;
  page?: number;
  limit?: number;
  sort?: string;
}

export function fetchGerakan(params: GerakanListParams = {}) {
  return apiRequest<GerakanStokView[]>(
    `/inventory/operasi/gerakan${qs({ ...params })}`,
  ).then(toPage);
}
export const getGerakan = (id: number) =>
  apiData<GerakanStokView>(`/inventory/operasi/gerakan/${id}`);
export const createGerakan = (body: GerakanCreate) =>
  apiData<GerakanStokView>("/inventory/operasi/gerakan", {
    method: "POST",
    body: JSON.stringify(body),
  });
export const konfirmasiGerakan = (id: number, body: GerakanKonfirmasi) =>
  apiData<GerakanStokView>(`/inventory/operasi/gerakan/${id}/konfirmasi`, {
    method: "POST",
    body: JSON.stringify(body),
  });
export const batalGerakan = (id: number, body: GerakanBatal) =>
  apiData<GerakanStokView>(`/inventory/operasi/gerakan/${id}/batal`, {
    method: "POST",
    body: JSON.stringify(body),
  });

/** Reservasi stok gerakan terbuka — 409 SALDO_TIDAK_CUKUP bila kurang. */
export const reservasiGerakan = (id: number) =>
  apiData<GerakanStokView>(`/inventory/operasi/gerakan/${id}/reservasi`, {
    method: "POST",
    body: "{}",
  });
/** Lepas reservasi gerakan (tanpa body). */
export const batalReservasiGerakan = (id: number) =>
  apiData<GerakanStokView>(`/inventory/operasi/gerakan/${id}/batal-reservasi`, {
    method: "POST",
    body: "{}",
  });

/* ------------------------------------------------------------------ */
/* Operasi — dokumen mutasi barang (patch 07)                          */
/* ------------------------------------------------------------------ */

export function fetchMutasiDokumen(params: MasterListParams = {}) {
  return apiRequest<MutasiDokumenView[]>(
    `/inventory/operasi/mutasi${qs({ ...params })}`,
  ).then(toPage);
}
/** Detail dokumen — id numeric ATAU token terenkripsi (pk-cipher, pola
 *  pemasok PUR; backend me-resolve via resolusiId). */
export const getMutasiDokumen = (id: number | string) =>
  apiData<MutasiDokumenView>(`/inventory/operasi/mutasi/${id}`);
export const createMutasiDokumen = (body: MutasiDokumenCreate) =>
  apiData<MutasiDokumenView>("/inventory/operasi/mutasi", {
    method: "POST",
    body: JSON.stringify(body),
  });
export const updateMutasiDokumen = (id: number, body: MutasiDokumenUpdate) =>
  apiData<MutasiDokumenView>(`/inventory/operasi/mutasi/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
export const ajukanMutasiDokumen = (id: number, body: MutasiAjukan) =>
  apiData<MutasiDokumenView>(`/inventory/operasi/mutasi/${id}/ajukan`, {
    method: "POST",
    body: JSON.stringify(body),
  });
export const keputusanMutasiDokumen = (id: number, body: MutasiKeputusan) =>
  apiData<MutasiDokumenView>(`/inventory/operasi/mutasi/${id}/keputusan`, {
    method: "POST",
    body: JSON.stringify(body),
  });
export const batalMutasiDokumen = (id: number, body: MutasiBatal) =>
  apiData<MutasiDokumenView>(`/inventory/operasi/mutasi/${id}/batal`, {
    method: "POST",
    body: JSON.stringify(body),
  });
export const hapusMutasiDokumen = (id: number) =>
  apiData<{ ok: true }>(`/inventory/operasi/mutasi/${id}`, { method: "DELETE" });

/* Generate mutasi dari GR PUR (patch 59) — jalur aktif GR→mutasi        */
/* ------------------------------------------------------------------ */

/**
 * GR PUR berstatus DITERIMA yang belum dimutasi & punya baris non-TOLAK —
 * kandidat sumber "Generate Mutasi dari GR" (1 GR = 1 mutasi).
 */
export const fetchGrEligibleMutasi = () =>
  apiData<GrEligibleView[]>("/inventory/operasi/mutasi/gr-eligible");

/**
 * Generate dokumen mutasi DRAFT jenis PENERIMAAN dari GR PUR terpilih —
 * item terkonversi ke satuan dasar + hargaSatuanPo (409 INV-022 bila GR
 * sudah dimutasi / tidak eligible; INV-016 konversi tak terdaftar).
 */
export const generateMutasiDariGr = (input: MutasiDariGr) =>
  apiData<MutasiDokumenView>("/inventory/operasi/mutasi/dari-gr", {
    method: "POST",
    body: JSON.stringify(input),
  });

/** Lot AKTIF satu produk — urut FEFO di FE (kedaluwarsa terdekat dulu).
 *  Endpoint lot dibaca lintas fitur (kontrak beku, duplikasi sadar). */
export function fetchLotFefo(idProduk: number | null | undefined) {
  return apiRequest<LotSerialView[]>(`/inventory/master/lot${qs({ idProduk, status: "AKTIF", limit: 200 })}`).then(
    toPage,
  );
}
