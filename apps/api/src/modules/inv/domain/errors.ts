// Sumber asli: master/gudang.service.ts (errGudangTersembunyi), master/lokasi.service.ts (errLokasiTersembunyi), operasi/mutasi.service.ts (errDokumenTersembunyi) — modul inv, gelombang 1 refactor domain (file sumber dihapus pada gelombang belakangan).
import { DomainError } from "@/core/common";
import { KODE_ERROR_INV } from "@nexierp/schemas";

/** 404 paritas "tidak ada data" — gudang di luar cakupan scope aktor. */
export function errGudangTersembunyi(id: number): DomainError {
  return DomainError.notFound(
    `Gudang id ${id} tidak ditemukan.`,
    KODE_ERROR_INV.TIDAK_DITEMUKAN,
  );
}

/** 404 paritas "tidak ada data" — lokasi di luar cakupan scope aktor. */
export function errLokasiTersembunyi(id: number): DomainError {
  return DomainError.notFound(
    `Lokasi id ${id} tidak ditemukan.`,
    KODE_ERROR_INV.TIDAK_DITEMUKAN,
  );
}

/** 404 paritas "tidak ada data" — dokumen mutasi di luar cakupan scope aktor. */
export function errDokumenTersembunyi(id: number): DomainError {
  return DomainError.notFound(
    `Dokumen mutasi id ${id} tidak ditemukan.`,
    KODE_ERROR_INV.TIDAK_DITEMUKAN,
  );
}
