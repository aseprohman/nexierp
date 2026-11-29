/**
 * Controller Gudang — CRUD gudang (route-centric guard).
 * GET/POST/GET :id/PATCH :id/DELETE :id → /inventory/master/gudang
 * Semua jalur baca/ubah/hapus ter-scope dimensi 'storages' (core_scope_*):
 * di luar cakupan = 404 (paritas "tidak ada data"); tanpa assignment = semua.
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
import { gudangCreateSchema, gudangUpdateSchema, gudangViewSchema } from "@nexierp/schemas";

import { mutationCtx } from "@/modules/inv/shared/inv.views";
import { GudangService } from "@/modules/inv/services/master/gudang.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/master/gudang")
export class GudangController {
  constructor(private readonly gudang: GudangService) {}

  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("status", "AKTIF / NONAKTIF.")
  @ApiQueryString("search", "Cari kode/nama gudang.")
  @ApiZodOk({ data: z.array(gudangViewSchema), meta: true, description: "Halaman gudang — ter-scope dimensi 'storages'." })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(
    @Query() query: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
  ) {
    return await this.gudang.list(query, user);
  }

  @Post()
  @ApiZodBody(gudangCreateSchema)
  @ApiZodOk({ data: gudangViewSchema, status: 201, description: "Gudang dibuat." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem409("Kode gudang duplikat.")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(gudangCreateSchema, body);
    return { data: await this.gudang.create(dto, mutationCtx(user, req)) };
  }

  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: gudangViewSchema, description: "Detail gudang — di luar cakupan = 404." })
  @ApiAuthProblems()
  @ApiProblem404("Gudang tidak ditemukan (INV-018) / di luar cakupan data-scope Anda.")
  async get(@Param("id") id: string, @CurrentUser() user: AuthenticatedUser | undefined) {
    return { data: await this.gudang.get(id, user) };
  }

  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(gudangUpdateSchema)
  @ApiZodOk({ data: gudangViewSchema, description: "Gudang diubah." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Gudang tidak ditemukan (INV-018).")
  @ApiProblem409("Versi bentrok (INV-017).")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(gudangUpdateSchema, body);
    return { data: await this.gudang.update(id, dto, mutationCtx(user, req)) };
  }

  @Delete(":id")
  @ApiIdParam()
  @ApiZodOk({ data: z.object({ ok: z.literal(true) }), description: "Gudang dihapus lunak." })
  @ApiAuthProblems()
  @ApiProblem404("Gudang tidak ditemukan (INV-018).")
  @ApiProblem409("Masih punya lokasi stok (INV-002).")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.gudang.remove(id, mutationCtx(user, req)) };
  }
}
