/**
 * Service WILAYAH — lookup referensi wilayah Indonesia (READ-ONLY).
 *
 * Mirror tabel MASTER `core_provinsi` → `core_kota` → `core_kecamatan` →
 * `core_kelurahan` (ddl/42-core-wilayah.sql; FK RESTRICT berjenjang; kode_pos
 * nullable ±0,29% desa pemekaran Papua). Kontrak VIEW = `@nexierp/schemas`
 * (core/wilayah.ts — wilayahProvinsiView/KotaView/KecamatanView/KelurahanView/
 * KelurahanLengkapView) — SATU sumber validasi FE & BE (guard G4/G5/G8).
 *
 * Query Drizzle (paging, sort whitelist, soft-delete, LEFT JOIN nama induk,
 * validasi filter induk 400 VAL-400) kini di `WilayahRepository` (executor
 * `Db | Tx` diteruskan service) — service = SATU pintu delegasi baca
 * non-transaksi, TANPA mutasi apa pun (tanpa uow/audit — referensi diisi
 * seed).
 */
import { Inject, Injectable } from "@nestjs/common";

import type { Page } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import type { Db } from "@/core/database/unit-of-work";
import type {
  WilayahKecamatanView,
  WilayahKelurahanLengkapView,
  WilayahKelurahanView,
  WilayahKotaView,
  WilayahProvinsiView,
} from "@nexierp/schemas";

import { WilayahRepository } from "@/modules/core/repositories/wilayah/wilayah.repository";

@Injectable()
export class WilayahService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly repo: WilayahRepository,
  ) {}

  /* -------------------------------------------------------------- */
  /* Provinsi                                                        */
  /* -------------------------------------------------------------- */

  /** List provinsi paged — filter ?search= nama; sort whitelist nama/kode/waktu. */
  async listProvinsi(query: unknown): Promise<Page<WilayahProvinsiView>> {
    return this.repo.listProvinsi(this.db, query);
  }

  /** Satu provinsi hidup — 404 NOTF-404 bila absen/ter-soft-delete. */
  async getProvinsi(id: number): Promise<WilayahProvinsiView> {
    return this.repo.getProvinsi(this.db, id);
  }

  /* -------------------------------------------------------------- */
  /* Kota (kabupaten/kota) — wajib konteks provinsi                  */
  /* -------------------------------------------------------------- */

  /**
   * List kota paged — WAJIB ?filter[idProvinsi]= (400 VAL-400 bila kosong);
   * filter[jenis] opsional (KOTA/KABUPATEN); ?search= nama.
   */
  async listKota(query: unknown): Promise<Page<WilayahKotaView>> {
    return this.repo.listKota(this.db, query);
  }

  /** Satu kota + nama provinsi — 404 NOTF-404 bila absen. */
  async getKota(id: number): Promise<WilayahKotaView> {
    return this.repo.getKota(this.db, id);
  }

  /* -------------------------------------------------------------- */
  /* Kecamatan — wajib konteks kota                                  */
  /* -------------------------------------------------------------- */

  /** List kecamatan paged — WAJIB ?filter[idKota]= (400); ?search= nama. */
  async listKecamatan(query: unknown): Promise<Page<WilayahKecamatanView>> {
    return this.repo.listKecamatan(this.db, query);
  }

  /** Satu kecamatan + nama kota — 404 NOTF-404 bila absen. */
  async getKecamatan(id: number): Promise<WilayahKecamatanView> {
    return this.repo.getKecamatan(this.db, id);
  }

  /* -------------------------------------------------------------- */
  /* Kelurahan — wajib konteks kecamatan; kode pos opsional persis    */
  /* -------------------------------------------------------------- */

  /**
   * List kelurahan paged — WAJIB ?filter[idKecamatan]= (400); filter[kodePos]
   * opsional (persis, mis. 40115); ?search= nama.
   */
  async listKelurahan(query: unknown): Promise<Page<WilayahKelurahanView>> {
    return this.repo.listKelurahan(this.db, query);
  }

  /**
   * Satu kelurahan + RANTAI LENGKAP (kecamatan/kota/provinsi — nama & kode)
   * — bahan alamat member & payload ongkir SHP (M55). 404 bila absen.
   */
  async getKelurahan(id: number): Promise<WilayahKelurahanLengkapView> {
    return this.repo.getKelurahan(this.db, id);
  }

  /* -------------------------------------------------------------- */
  /* Kode pos — daftar kelurahan dengan kode_pos persis               */
  /* -------------------------------------------------------------- */

  /**
   * List kelurahan ber-kode pos persis (paged ringkas) — konsumen FE cek
   * otomatis kode pos & SHP (M55). Param `kodePos` sudah tervalidasi 5 digit
   * di controller (VAL-400).
   */
  async listKodePos(
    kodePos: string,
    query: unknown,
  ): Promise<Page<WilayahKelurahanView>> {
    return this.repo.listKodePos(this.db, kodePos, query);
  }
}
