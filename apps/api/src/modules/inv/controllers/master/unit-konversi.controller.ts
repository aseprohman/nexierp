/**
 * Controller Konversi Satuan (patch 05) — pola sama dengan unit
 * (route-centric guard).
 *
 * GET    /inventory/master/unit-konversi       — Page<UnitKonversiView>
 * POST   /inventory/master/unit-konversi       — buat (409 pasangan terpakai)
 * GET    /inventory/master/unit-konversi/:id   — detail
 * PATCH  /inventory/master/unit-konversi/:id   — ubah (409 INV-017)
 * DELETE /inventory/master/unit-konversi/:id   — hapus lunak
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
  unitKonversiCreateSchema,
  unitKonversiUpdateSchema,
  unitKonversiViewSchema,
} from "@nexierp/schemas";

import { mutationCtx } from "@/modules/inv/shared/inv.views";
import { UnitKonversiService } from "@/modules/inv/services/master/unit-konversi.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/master/unit-konversi")
export class UnitKonversiController {
  constructor(private readonly konversi: UnitKonversiService) {}

  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("status", "AKTIF / NONAKTIF.")
  @ApiQueryString("search", "Cari kode/nama unit asal/tujuan (ILIKE).")
  @ApiZodOk({ data: z.array(unitKonversiViewSchema), meta: true, description: "Halaman konversi satuan." })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(@Query() query: unknown) {
    return await this.konversi.list(query);
  }

  @Post()
  @ApiZodBody(unitKonversiCreateSchema)
  @ApiZodOk({ data: unitKonversiViewSchema, status: 201, description: "Konversi dibuat." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem409("Pasangan unit sudah punya konversi (atau arah baliknya).")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(unitKonversiCreateSchema, body);
    return { data: await this.konversi.create(dto, mutationCtx(user, req)) };
  }

  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: unitKonversiViewSchema, description: "Detail konversi." })
  @ApiAuthProblems()
  @ApiProblem404("Konversi tidak ditemukan (INV-018).")
  async get(@Param("id") id: string) {
    return { data: await this.konversi.get(id) };
  }

  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(unitKonversiUpdateSchema)
  @ApiZodOk({ data: unitKonversiViewSchema, description: "Konversi diubah." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Konversi tidak ditemukan (INV-018).")
  @ApiProblem409("Versi bentrok (INV-017) / pasangan unit terpakai.")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(unitKonversiUpdateSchema, body);
    return { data: await this.konversi.update(id, dto, mutationCtx(user, req)) };
  }

  @Delete(":id")
  @ApiIdParam()
  @ApiZodOk({ data: z.object({ ok: z.literal(true) }), description: "Konversi dihapus lunak." })
  @ApiAuthProblems()
  @ApiProblem404("Konversi tidak ditemukan (INV-018).")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.konversi.remove(id, mutationCtx(user, req)) };
  }
}
