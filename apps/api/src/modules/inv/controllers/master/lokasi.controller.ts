/**
 * Controller Lokasi Stok — CRUD lokasi; DELETE ditolak bila saldo ≠ 0.
 * GET/POST/GET :id/PATCH :id/DELETE :id → /inventory/master/lokasi
 * Baca/ubah/hapus ter-scope dimensi 'storages' via gudang induk (core_scope_*):
 * di luar cakupan = 404; pindah gudang ke luar whitelist = 409 INV-021.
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
import { lokasiStokCreateSchema, lokasiStokUpdateSchema, lokasiStokViewSchema } from "@nexierp/schemas";

import { mutationCtx } from "@/modules/inv/shared/inv.views";
import { LokasiService } from "@/modules/inv/services/master/lokasi.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/master/lokasi")
export class LokasiController {
  constructor(private readonly lokasi: LokasiService) {}

  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("jenis", "INTERNAL / VENDOR / CUSTOMER / PRODUKSI / SCRAP.")
  @ApiFilterQuery("idGudang", "Id gudang induk.")
  @ApiQueryString("search", "Cari kode/nama lokasi.")
  @ApiZodOk({ data: z.array(lokasiStokViewSchema), meta: true, description: "Halaman lokasi stok — ter-scope dimensi 'storages' via gudang induk." })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(
    @Query() query: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
  ) {
    return await this.lokasi.list(query, user);
  }

  @Post()
  @ApiZodBody(lokasiStokCreateSchema)
  @ApiZodOk({ data: lokasiStokViewSchema, status: 201, description: "Lokasi dibuat." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem409("Kode lokasi duplikat / gudang tidak ditemukan.")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(lokasiStokCreateSchema, body);
    return { data: await this.lokasi.create(dto, mutationCtx(user, req)) };
  }

  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: lokasiStokViewSchema, description: "Detail lokasi — di luar cakupan = 404." })
  @ApiAuthProblems()
  @ApiProblem404("Lokasi tidak ditemukan (INV-018) / di luar cakupan data-scope Anda.")
  async get(@Param("id") id: string, @CurrentUser() user: AuthenticatedUser | undefined) {
    return { data: await this.lokasi.get(id, user) };
  }

  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(lokasiStokUpdateSchema)
  @ApiZodOk({ data: lokasiStokViewSchema, description: "Lokasi diubah." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Lokasi tidak ditemukan (INV-018) / di luar cakupan data-scope Anda.")
  @ApiProblem409("Versi bentrok (INV-017) / INTERNAL tanpa gudang (INV-003) / pindah gudang ke luar cakupan (INV-021).")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(lokasiStokUpdateSchema, body);
    return { data: await this.lokasi.update(id, dto, mutationCtx(user, req)) };
  }

  @Delete(":id")
  @ApiIdParam()
  @ApiZodOk({ data: z.object({ ok: z.literal(true) }), description: "Lokasi dihapus lunak." })
  @ApiAuthProblems()
  @ApiProblem404("Lokasi tidak ditemukan (INV-018).")
  @ApiProblem409("Lokasi masih berisi saldo (INV-014).")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.lokasi.remove(id, mutationCtx(user, req)) };
  }
}
