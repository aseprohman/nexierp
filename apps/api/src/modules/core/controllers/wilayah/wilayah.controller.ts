/**
 * Controller WILAYAH — lookup referensi wilayah Indonesia (area system,
 * ddl/42-core-wilayah) — READ-ONLY (tanpa DTO tulis: referensi diisi seed
 * terpercaya, bukan form).
 *
 * GET /system/wilayah/provinsi            — list paged (?page&limit&sort&search)
 * GET /system/wilayah/provinsi/:id        — satu provinsi
 * GET /system/wilayah/kota                — list paged, WAJIB filter[idProvinsi]
 *                                           (+filter[jenis] opsional, search)
 * GET /system/wilayah/kota/:id            — kota + nama provinsi
 * GET /system/wilayah/kecamatan           — list paged, WAJIB filter[idKota]
 * GET /system/wilayah/kecamatan/:id       — kecamatan + nama kota
 * GET /system/wilayah/kelurahan           — list paged, WAJIB
 *                                           filter[idKecamatan] (+filter[kodePos]
 *                                           opsional persis)
 * GET /system/wilayah/kelurahan/:id       — kelurahan + rantai lengkap
 *                                           (kecamatan/kota/provinsi)
 * GET /system/wilayah/kodepos/:kodepos    — daftar kelurahan kode pos persis
 *                                           (5 digit; paged ringkas)
 *
 * Penegakan permission = ROUTE-CENTRIC (pola seluruh controller system/):
 * TANPA @RequirePermission — guard mencocokkan (method, path) →
 * permission_code `system.wilayah.<action>` di core_routes (isi via
 * podman/scanroutes.sh — dijalankan integrator setelah ini).
 *
 * Kontrak DTO/VIEW hanya dari `@nexierp/schemas` (core/wilayah.ts) — tanpa
 * DTO lokal; query lookup pakai query mentah → PageRequest.fromQuery di
 * service (konvensi §6).
 */
import { Controller, Get, Param, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiParam, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard } from "@/core/auth";
import { PermissionsGuard } from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiFilterQuery,
  ApiIdParam,
  ApiPageQueries,
  ApiProblem400,
  ApiProblem404,
  ApiQueryString,
  ApiZodOk,
  DomainError,
} from "@/core/common";
import {
  wilayahKecamatanViewSchema,
  wilayahKelurahanLengkapViewSchema,
  wilayahKelurahanViewSchema,
  wilayahKotaViewSchema,
  wilayahProvinsiViewSchema,
} from "@nexierp/schemas";

import { parseIdParam } from "@/modules/core/shared/views";
import { KODE_POS_RE } from "@/modules/core/types/wilayah-types";
import { WilayahService } from "@/modules/core/services/wilayah/wilayah.service";

@ApiTags("system-wilayah")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("system/wilayah")
export class WilayahController {
  constructor(private readonly svc: WilayahService) {}

  /* -------------------------------------------------------------- */
  /* Provinsi                                                        */
  /* -------------------------------------------------------------- */

  /** List provinsi paged — filter ?search= nama; sort nama/kode/waktu. */
  @Get("provinsi")
  @ApiPageQueries()
  @ApiQueryString("search", "Cari nama provinsi (ILIKE %q%).")
  @ApiZodOk({
    data: z.array(wilayahProvinsiViewSchema),
    meta: true,
    description:
      "Halaman provinsi hidup (deleted_at NULL) — default urut nama; sort whitelist: nama/kode/created_at/updated_at (alias camel diterima).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  async listProvinsi(@Query() query: unknown) {
    return this.svc.listProvinsi(query);
  }

  /** Satu provinsi — 404 problem+json bila absen/ter-soft-delete. */
  @Get("provinsi/:id")
  @ApiIdParam()
  @ApiZodOk({
    data: wilayahProvinsiViewSchema,
    description: "Detail satu provinsi hidup.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Provinsi tidak ditemukan (NOTF-404).")
  async getProvinsi(@Param("id") id: string) {
    return { data: await this.svc.getProvinsi(parseIdParam(id)) };
  }

  /* -------------------------------------------------------------- */
  /* Kota (kabupaten/kota) — wajib konteks provinsi                  */
  /* -------------------------------------------------------------- */

  /** List kota paged — WAJIB filter[idProvinsi] (cascading picker). */
  @Get("kota")
  @ApiPageQueries()
  @ApiFilterQuery("idProvinsi", "WAJIB — id provinsi induk (lookup berjenjang; kosong → 400 VAL-400).")
  @ApiFilterQuery("jenis", "Opsional — KOTA / KABUPATEN.")
  @ApiQueryString("search", "Cari nama kota/kabupaten (ILIKE %q%).")
  @ApiZodOk({
    data: z.array(wilayahKotaViewSchema),
    meta: true,
    description:
      "Halaman kota hidup dalam satu provinsi (deleted_at NULL) — default urut nama; sort whitelist: nama/kode/created_at/updated_at.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  async listKota(@Query() query: unknown) {
    return this.svc.listKota(query);
  }

  /** Satu kota + nama provinsi — 404 bila absen. */
  @Get("kota/:id")
  @ApiIdParam()
  @ApiZodOk({
    data: wilayahKotaViewSchema,
    description: "Detail satu kota hidup + nama provinsi induknya.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Kota tidak ditemukan (NOTF-404).")
  async getKota(@Param("id") id: string) {
    return { data: await this.svc.getKota(parseIdParam(id)) };
  }

  /* -------------------------------------------------------------- */
  /* Kecamatan — wajib konteks kota                                  */
  /* -------------------------------------------------------------- */

  /** List kecamatan paged — WAJIB filter[idKota] (cascading picker). */
  @Get("kecamatan")
  @ApiPageQueries()
  @ApiFilterQuery("idKota", "WAJIB — id kota/kabupaten induk (kosong → 400 VAL-400).")
  @ApiQueryString("search", "Cari nama kecamatan (ILIKE %q%).")
  @ApiZodOk({
    data: z.array(wilayahKecamatanViewSchema),
    meta: true,
    description:
      "Halaman kecamatan hidup dalam satu kota (deleted_at NULL) — default urut nama; sort whitelist: nama/kode/created_at/updated_at.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  async listKecamatan(@Query() query: unknown) {
    return this.svc.listKecamatan(query);
  }

  /** Satu kecamatan + nama kota — 404 bila absen. */
  @Get("kecamatan/:id")
  @ApiIdParam()
  @ApiZodOk({
    data: wilayahKecamatanViewSchema,
    description: "Detail satu kecamatan hidup + nama kota induknya.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Kecamatan tidak ditemukan (NOTF-404).")
  async getKecamatan(@Param("id") id: string) {
    return { data: await this.svc.getKecamatan(parseIdParam(id)) };
  }

  /* -------------------------------------------------------------- */
  /* Kelurahan — wajib konteks kecamatan; kode pos opsional           */
  /* -------------------------------------------------------------- */

  /** List kelurahan paged — WAJIB filter[idKecamatan]; filter[kodePos] persis. */
  @Get("kelurahan")
  @ApiPageQueries()
  @ApiFilterQuery("idKecamatan", "WAJIB — id kecamatan induk (kosong → 400 VAL-400).")
  @ApiFilterQuery("kodePos", "Opsional — kode pos PERSIS 5 digit (mis. 40115).")
  @ApiQueryString("search", "Cari nama kelurahan/desa (ILIKE %q%).")
  @ApiZodOk({
    data: z.array(wilayahKelurahanViewSchema),
    meta: true,
    description:
      "Halaman kelurahan hidup dalam satu kecamatan (deleted_at NULL) — kodePos NULL = belum tercantum di sumber resmi; sort whitelist: nama/kode/created_at/updated_at.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  async listKelurahan(@Query() query: unknown) {
    return this.svc.listKelurahan(query);
  }

  /** Satu kelurahan + rantai lengkap (kecamatan/kota/provinsi) — 404 bila absen. */
  @Get("kelurahan/:id")
  @ApiIdParam()
  @ApiZodOk({
    data: wilayahKelurahanLengkapViewSchema,
    description:
      "Detail kelurahan + nama & kode berjenjang (kecamatan/kota/provinsi) — bahan alamat member & payload ongkir SHP (M55).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Kelurahan tidak ditemukan (NOTF-404).")
  async getKelurahan(@Param("id") id: string) {
    return { data: await this.svc.getKelurahan(parseIdParam(id)) };
  }

  /* -------------------------------------------------------------- */
  /* Kode pos                                                        */
  /* -------------------------------------------------------------- */

  /** Daftar kelurahan ber-kode pos persis (paged ringkas) — cek otomatis FE/SHP. */
  @Get("kodepos/:kodepos")
  @ApiParam({
    name: "kodepos",
    required: true,
    description: "Kode pos PERSIS 5 digit angka (mis. 40115) — lain dari itu → 400 VAL-400.",
    schema: { type: "string", pattern: "^\\d{5}$" },
  })
  @ApiPageQueries()
  @ApiQueryString("search", "Cari nama kelurahan/desa dalam hasil kode pos (ILIKE %q%).")
  @ApiZodOk({
    data: z.array(wilayahKelurahanViewSchema),
    meta: true,
    description:
      "Halaman kelurahan dengan kode_pos persis (deleted_at NULL) + nama kecamatan — default urut nama.",
  })
  @ApiProblem400("Param kodepos bukan 5 digit / query tidak valid (VAL-400).")
  @ApiAuthProblems()
  async listKodePos(
    @Param("kodepos") kodepos: string,
    @Query() query: unknown,
  ) {
    if (!KODE_POS_RE.test(kodepos)) {
      throw DomainError.validation([
        {
          field: "kodepos",
          message: `Kode pos harus tepat 5 digit angka (diterima: ${kodepos}).`,
        },
      ]);
    }
    return this.svc.listKodePos(kodepos, query);
  }
}
