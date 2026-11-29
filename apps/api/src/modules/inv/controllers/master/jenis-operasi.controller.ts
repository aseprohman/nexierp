/**
 * Controller Jenis Operasi (patch 04 — P1 #8).
 *
 * GET    /inventory/master/jenis-operasi       — Page<JenisOperasiView>
 * POST   /inventory/master/jenis-operasi       — buat (jenisOperasiCreateSchema)
 * GET    /inventory/master/jenis-operasi/:id   — detail
 * PATCH  /inventory/master/jenis-operasi/:id   — ubah (409 INV-017)
 * DELETE /inventory/master/jenis-operasi/:id   — hapus lunak (409 INV-002 bila dipakai)
 *
 * Penegakan permission = ROUTE-CENTRIC (PermissionsGuard v2) — TANPA
 * @RequirePermission, ikuti konvensi repo.
 */
import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard, type RequestLike } from "@/core/auth";
import { CurrentUser, PermissionsGuard, type AuthenticatedUser } from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiFilterQuery,
  ApiIdParam,
  ApiPageQueries,
  ApiProblem400,
  ApiProblem404,
  ApiProblem409,
  ApiQueryString,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import {
  jenisOperasiCreateSchema,
  jenisOperasiUpdateSchema,
  jenisOperasiViewSchema,
} from "@nexierp/schemas";

import { mutationCtx } from "@/modules/inv/shared/inv.views";
import { JenisOperasiService } from "@/modules/inv/services/master/jenis-operasi.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/master/jenis-operasi")
export class JenisOperasiController {
  constructor(private readonly jenisOperasi: JenisOperasiService) {}

  /** Daftar jenis operasi — pagination + filter. */
  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("jenisGerakan", "PENERIMAAN / PENGIRIMAN / TRANSFER_INTERNAL / PRODUKSI / SCRAP / PENYESUAIAN.")
  @ApiFilterQuery("status", "AKTIF / NONAKTIF.")
  @ApiQueryString("search", "Cari kode/nama jenis operasi (ILIKE).")
  @ApiZodOk({
    data: z.array(jenisOperasiViewSchema),
    meta: true,
    description: "Halaman jenis operasi.",
  })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(@Query() query: unknown) {
    return await this.jenisOperasi.list(query);
  }

  /** Buat jenis operasi baru. */
  @Post()
  @ApiZodBody(jenisOperasiCreateSchema)
  @ApiZodOk({
    data: jenisOperasiViewSchema,
    status: 201,
    description: "Jenis operasi dibuat.",
  })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem409("Kode duplikat / lokasi default tidak ditemukan.")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(jenisOperasiCreateSchema, body);
    const data = await this.jenisOperasi.create(dto, mutationCtx(user, req));
    return { data };
  }

  /** Detail jenis operasi. */
  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: jenisOperasiViewSchema, description: "Detail jenis operasi." })
  @ApiAuthProblems()
  @ApiProblem404("Jenis operasi tidak ditemukan (INV-018).")
  async get(@Param("id") id: string) {
    return { data: await this.jenisOperasi.get(id) };
  }

  /** Ubah jenis operasi — wajib `version` (If-Match). */
  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(jenisOperasiUpdateSchema)
  @ApiZodOk({ data: jenisOperasiViewSchema, description: "Jenis operasi diubah." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Jenis operasi tidak ditemukan (INV-018).")
  @ApiProblem409("Versi bentrok (INV-017) / kode duplikat.")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(jenisOperasiUpdateSchema, body);
    const data = await this.jenisOperasi.update(id, dto, mutationCtx(user, req));
    return { data };
  }

  /** Hapus lunak — diblokir bila masih dipakai gerakan (INV-002). */
  @Delete(":id")
  @ApiIdParam()
  @ApiZodOk({ data: z.object({ ok: z.literal(true) }), description: "Jenis operasi dihapus lunak." })
  @ApiAuthProblems()
  @ApiProblem404("Jenis operasi tidak ditemukan (INV-018).")
  @ApiProblem409("Masih dipakai gerakan (INV-002).")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.jenisOperasi.remove(id, mutationCtx(user, req)) };
  }
}
