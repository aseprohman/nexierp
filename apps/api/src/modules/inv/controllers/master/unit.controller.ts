/**
 * Controller Unit Ukur — pola sama dengan kategori (route-centric guard).
 * Konversi antar unit hidup di UnitKonversiController (patch 05 —
 * rasio_ke_dasar dihapus, terbukti write-only).
 *
 * GET    /inventory/master/unit       — Page<UnitUkurView>
 * POST   /inventory/master/unit       — buat
 * GET    /inventory/master/unit/:id   — detail
 * PATCH  /inventory/master/unit/:id   — ubah (409 INV-017)
 * DELETE /inventory/master/unit/:id   — hapus lunak (409 INV-002)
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
import { unitUkurCreateSchema, unitUkurUpdateSchema, unitUkurViewSchema } from "@nexierp/schemas";

import { mutationCtx } from "@/modules/inv/shared/inv.views";
import { UnitService } from "@/modules/inv/services/master/unit.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/master/unit")
export class UnitController {
  constructor(private readonly unit: UnitService) {}

  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("status", "AKTIF / NONAKTIF.")
  @ApiQueryString("search", "Cari kode/nama unit (ILIKE).")
  @ApiZodOk({ data: z.array(unitUkurViewSchema), meta: true, description: "Halaman unit ukur." })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(@Query() query: unknown) {
    return await this.unit.list(query);
  }

  @Post()
  @ApiZodBody(unitUkurCreateSchema)
  @ApiZodOk({ data: unitUkurViewSchema, status: 201, description: "Unit dibuat." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem409("Kode unit duplikat.")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(unitUkurCreateSchema, body);
    return { data: await this.unit.create(dto, mutationCtx(user, req)) };
  }

  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: unitUkurViewSchema, description: "Detail unit." })
  @ApiAuthProblems()
  @ApiProblem404("Unit tidak ditemukan (INV-018).")
  async get(@Param("id") id: string) {
    return { data: await this.unit.get(id) };
  }

  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(unitUkurUpdateSchema)
  @ApiZodOk({ data: unitUkurViewSchema, description: "Unit diubah." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Unit tidak ditemukan (INV-018).")
  @ApiProblem409("Versi bentrok (INV-017) / kode duplikat.")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(unitUkurUpdateSchema, body);
    return { data: await this.unit.update(id, dto, mutationCtx(user, req)) };
  }

  @Delete(":id")
  @ApiIdParam()
  @ApiZodOk({ data: z.object({ ok: z.literal(true) }), description: "Unit dihapus lunak." })
  @ApiAuthProblems()
  @ApiProblem404("Unit tidak ditemukan (INV-018).")
  @ApiProblem409("Masih dirujuk produk/gerakan (INV-002).")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.unit.remove(id, mutationCtx(user, req)) };
  }
}
