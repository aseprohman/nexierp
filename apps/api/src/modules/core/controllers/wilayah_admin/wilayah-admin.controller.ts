/**
 * Controller WILAYAH ADMIN — CRUD (tulis) referensi wilayah Indonesia
 * (area system, ddl/42-core-wilayah).
 *
 * POST   /system/wilayah/provinsi        — buat provinsi (kode 2 digit)
 * PATCH  /system/wilayah/provinsi/:id    — ubah provinsi (nama; kode bila
 *                                          tanpa child kota)
 * DELETE /system/wilayah/provinsi/:id    — soft delete (body {version})
 * POST   /system/wilayah/kota            — buat kota/kabupaten (4 digit;
 *                                          prefix provinsi dicek service)
 * PATCH  /system/wilayah/kota/:id        — ubah kota (nama/jenis/parent/kode)
 * DELETE /system/wilayah/kota/:id        — soft delete
 * POST   /system/wilayah/kecamatan       — buat kecamatan (6 digit)
 * PATCH  /system/wilayah/kecamatan/:id   — ubah kecamatan
 * DELETE /system/wilayah/kecamatan/:id   — soft delete
 * POST   /system/wilayah/kelurahan       — buat kelurahan (10 digit + kodePos)
 * PATCH  /system/wilayah/kelurahan/:id   — ubah kelurahan
 * DELETE /system/wilayah/kelurahan/:id   — soft delete
 *
 * Base path SAMA dengan lookup baca (system/wilayah) tapi berkas/fitur FOLDER
 * BERBEDA (`wilayah_admin/`) → SET RBAC TERPISAH `system.wilayah_admin`
 * (lookup baca = SET `system.wilayah`) — shipment_staf yang hanya lookup
 * TIDAK otomatis dapat tulis; admin global dapat semua SET via bootstrap
 * scanroutes.
 *
 * Penegakan permission = ROUTE-CENTRIC (pola seluruh controller system/):
 * TANPA @RequirePermission — guard mencocokkan (method, path) →
 * permission_code `system.wilayah_admin.<controller>.<handler>` di
 * core_routes (isi via podman/scanroutes.sh).
 *
 * Kontrak DTO/VIEW hanya dari `@nexierp/schemas` (core/wilayah.ts — Buat/
 * Ubah/Hapus per level + view lookup); parse body via parseWith (400 VAL-400
 * problem+json); guard bisnis (prefix kode, version, child, duplikat) di
 * WilayahAdminService (WLY-001…WLY-005).
 */
import {
  Body,
  Controller,
  Delete,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";

import { JwtAuthGuard, type RequestLike } from "@/core/auth";
import {
  CurrentUser,
  PermissionsGuard,
  type AuthenticatedUser,
} from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiIdParam,
  ApiProblem400,
  ApiProblem404,
  ApiProblem409,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import {
  wilayahKecamatanBuatSchema,
  wilayahKecamatanHapusSchema,
  wilayahKecamatanUbahSchema,
  wilayahKecamatanViewSchema,
  wilayahKelurahanBuatSchema,
  wilayahKelurahanHapusSchema,
  wilayahKelurahanUbahSchema,
  wilayahKelurahanViewSchema,
  wilayahKotaBuatSchema,
  wilayahKotaHapusSchema,
  wilayahKotaUbahSchema,
  wilayahKotaViewSchema,
  wilayahProvinsiBuatSchema,
  wilayahProvinsiHapusSchema,
  wilayahProvinsiUbahSchema,
  wilayahProvinsiViewSchema,
} from "@nexierp/schemas";

import { mutationCtx, parseIdParam } from "@/modules/core/shared/views";
import { okTrueSchema } from "@/modules/core/types/wilayah-admin-types";
import { WilayahAdminService } from "@/modules/core/services/wilayah_admin/wilayah-admin.service";

@ApiTags("system-wilayah-admin")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("system/wilayah")
export class WilayahAdminController {
  constructor(private readonly svc: WilayahAdminService) {}

  /* -------------------------------------------------------------- */
  /* Provinsi                                                        */
  /* -------------------------------------------------------------- */

  /** Buat provinsi — kode Kemendagri 2 digit unik hidup (WLY-004 bila duplikat). */
  @Post("provinsi")
  @ApiZodBody(wilayahProvinsiBuatSchema)
  @ApiZodOk({
    data: wilayahProvinsiViewSchema,
    status: 201,
    description: "Provinsi dibuat — kembalikan view provinsi.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem409("Kode provinsi sudah dipakai baris hidup lain (WLY-004).")
  async createProvinsi(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(wilayahProvinsiBuatSchema, body);
    return { data: await this.svc.createProvinsi(dto, mutationCtx(user, req)) };
  }

  /**
   * Ubah provinsi — nama bebas; kode hanya bila tanpa child kota (WLY-001).
   * `version` wajib (optimistic locking — WLY-002).
   */
  @Patch("provinsi/:id")
  @ApiIdParam()
  @ApiZodBody(
    wilayahProvinsiUbahSchema,
    "Field opsional; `version` wajib (optimistic locking).",
  )
  @ApiZodOk({
    data: wilayahProvinsiViewSchema,
    description: "Provinsi ter-update — kembalikan view provinsi.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Provinsi tidak ditemukan / ter-soft-delete (WLY-005).")
  @ApiProblem409("Version bentrok (WLY-002) / kode duplikat (WLY-004).")
  async updateProvinsi(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(wilayahProvinsiUbahSchema, body);
    return {
      data: await this.svc.updateProvinsi(
        parseIdParam(id),
        dto,
        mutationCtx(user, req),
      ),
    };
  }

  /** Soft delete provinsi — 409 WLY-003 bila masih punya kota hidup. */
  @Delete("provinsi/:id")
  @ApiIdParam()
  @ApiZodBody(wilayahProvinsiHapusSchema, "Soft delete — `version` wajib.")
  @ApiZodOk({
    data: okTrueSchema,
    description: "Provinsi di-soft-delete (deleted_at terisi).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Provinsi tidak ditemukan / ter-soft-delete (WLY-005).")
  @ApiProblem409(
    "Version bentrok (WLY-002) / masih punya kota hidup (WLY-003).",
  )
  async deleteProvinsi(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(wilayahProvinsiHapusSchema, body);
    return {
      data: await this.svc.deleteProvinsi(
        parseIdParam(id),
        dto,
        mutationCtx(user, req),
      ),
    };
  }

  /* -------------------------------------------------------------- */
  /* Kota (kabupaten/kota) — parent provinsi                         */
  /* -------------------------------------------------------------- */

  /** Buat kota — prefix kode = provinsi induk (WLY-001); parent 404 WLY-005. */
  @Post("kota")
  @ApiZodBody(wilayahKotaBuatSchema)
  @ApiZodOk({
    data: wilayahKotaViewSchema,
    status: 201,
    description: "Kota/kabupaten dibuat — view kota + nama provinsi.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Provinsi induk tidak ditemukan (WLY-005).")
  @ApiProblem409("Kode kota sudah dipakai baris hidup lain (WLY-004).")
  async createKota(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(wilayahKotaBuatSchema, body);
    return { data: await this.svc.createKota(dto, mutationCtx(user, req)) };
  }

  /** Ubah kota — prefix/parent/child dijaga service (WLY-001); version WLY-002. */
  @Patch("kota/:id")
  @ApiIdParam()
  @ApiZodBody(
    wilayahKotaUbahSchema,
    "Field opsional; `version` wajib (optimistic locking).",
  )
  @ApiZodOk({
    data: wilayahKotaViewSchema,
    description: "Kota ter-update — view kota + nama provinsi.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404(
    "Kota / provinsi induk tidak ditemukan / ter-soft-delete (WLY-005).",
  )
  @ApiProblem409(
    "Version bentrok (WLY-002) / kode dipakai kecamatan (WLY-001) / kode duplikat (WLY-004).",
  )
  async updateKota(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(wilayahKotaUbahSchema, body);
    return {
      data: await this.svc.updateKota(
        parseIdParam(id),
        dto,
        mutationCtx(user, req),
      ),
    };
  }

  /** Soft delete kota — 409 WLY-003 bila masih punya kecamatan hidup. */
  @Delete("kota/:id")
  @ApiIdParam()
  @ApiZodBody(wilayahKotaHapusSchema, "Soft delete — `version` wajib.")
  @ApiZodOk({
    data: okTrueSchema,
    description: "Kota di-soft-delete (deleted_at terisi).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Kota tidak ditemukan / ter-soft-delete (WLY-005).")
  @ApiProblem409(
    "Version bentrok (WLY-002) / masih punya kecamatan hidup (WLY-003).",
  )
  async deleteKota(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(wilayahKotaHapusSchema, body);
    return {
      data: await this.svc.deleteKota(
        parseIdParam(id),
        dto,
        mutationCtx(user, req),
      ),
    };
  }

  /* -------------------------------------------------------------- */
  /* Kecamatan — parent kota                                         */
  /* -------------------------------------------------------------- */

  /** Buat kecamatan — prefix kode = kota induk (WLY-001); parent 404 WLY-005. */
  @Post("kecamatan")
  @ApiZodBody(wilayahKecamatanBuatSchema)
  @ApiZodOk({
    data: wilayahKecamatanViewSchema,
    status: 201,
    description: "Kecamatan dibuat — view kecamatan + nama kota.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Kota induk tidak ditemukan (WLY-005).")
  @ApiProblem409("Kode kecamatan sudah dipakai baris hidup lain (WLY-004).")
  async createKecamatan(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(wilayahKecamatanBuatSchema, body);
    return { data: await this.svc.createKecamatan(dto, mutationCtx(user, req)) };
  }

  /** Ubah kecamatan — prefix/parent/child dijaga service (WLY-001). */
  @Patch("kecamatan/:id")
  @ApiIdParam()
  @ApiZodBody(
    wilayahKecamatanUbahSchema,
    "Field opsional; `version` wajib (optimistic locking).",
  )
  @ApiZodOk({
    data: wilayahKecamatanViewSchema,
    description: "Kecamatan ter-update — view kecamatan + nama kota.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404(
    "Kecamatan / kota induk tidak ditemukan / ter-soft-delete (WLY-005).",
  )
  @ApiProblem409(
    "Version bentrok (WLY-002) / kode dipakai kelurahan (WLY-001) / kode duplikat (WLY-004).",
  )
  async updateKecamatan(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(wilayahKecamatanUbahSchema, body);
    return {
      data: await this.svc.updateKecamatan(
        parseIdParam(id),
        dto,
        mutationCtx(user, req),
      ),
    };
  }

  /** Soft delete kecamatan — 409 WLY-003 bila masih punya kelurahan hidup. */
  @Delete("kecamatan/:id")
  @ApiIdParam()
  @ApiZodBody(wilayahKecamatanHapusSchema, "Soft delete — `version` wajib.")
  @ApiZodOk({
    data: okTrueSchema,
    description: "Kecamatan di-soft-delete (deleted_at terisi).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Kecamatan tidak ditemukan / ter-soft-delete (WLY-005).")
  @ApiProblem409(
    "Version bentrok (WLY-002) / masih punya kelurahan hidup (WLY-003).",
  )
  async deleteKecamatan(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(wilayahKecamatanHapusSchema, body);
    return {
      data: await this.svc.deleteKecamatan(
        parseIdParam(id),
        dto,
        mutationCtx(user, req),
      ),
    };
  }

  /* -------------------------------------------------------------- */
  /* Kelurahan/Desa — parent kecamatan                               */
  /* -------------------------------------------------------------- */

  /** Buat kelurahan — prefix kode = kecamatan induk; kodePos opsional (5 digit). */
  @Post("kelurahan")
  @ApiZodBody(wilayahKelurahanBuatSchema)
  @ApiZodOk({
    data: wilayahKelurahanViewSchema,
    status: 201,
    description: "Kelurahan/desa dibuat — view kelurahan + nama kecamatan.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Kecamatan induk tidak ditemukan (WLY-005).")
  @ApiProblem409("Kode kelurahan sudah dipakai baris hidup lain (WLY-004).")
  async createKelurahan(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(wilayahKelurahanBuatSchema, body);
    return {
      data: await this.svc.createKelurahan(dto, mutationCtx(user, req)),
    };
  }

  /** Ubah kelurahan — tanpa child: kode/parent bebas (prefix tetap, WLY-001);
   * `kodePos: null` menghapus kode pos. */
  @Patch("kelurahan/:id")
  @ApiIdParam()
  @ApiZodBody(
    wilayahKelurahanUbahSchema,
    "Field opsional; `version` wajib; `kodePos: null` menghapus kode pos.",
  )
  @ApiZodOk({
    data: wilayahKelurahanViewSchema,
    description: "Kelurahan ter-update — view kelurahan + nama kecamatan.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404(
    "Kelurahan / kecamatan induk tidak ditemukan / ter-soft-delete (WLY-005).",
  )
  @ApiProblem409(
    "Version bentrok (WLY-002) / kode duplikat (WLY-004).",
  )
  async updateKelurahan(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(wilayahKelurahanUbahSchema, body);
    return {
      data: await this.svc.updateKelurahan(
        parseIdParam(id),
        dto,
        mutationCtx(user, req),
      ),
    };
  }

  /** Soft delete kelurahan — level daun (tanpa child): langsung boleh. */
  @Delete("kelurahan/:id")
  @ApiIdParam()
  @ApiZodBody(wilayahKelurahanHapusSchema, "Soft delete — `version` wajib.")
  @ApiZodOk({
    data: okTrueSchema,
    description: "Kelurahan di-soft-delete (deleted_at terisi).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Kelurahan tidak ditemukan / ter-soft-delete (WLY-005).")
  @ApiProblem409("Version bentrok (WLY-002).")
  async deleteKelurahan(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(wilayahKelurahanHapusSchema, body);
    return {
      data: await this.svc.deleteKelurahan(
        parseIdParam(id),
        dto,
        mutationCtx(user, req),
      ),
    };
  }
}
