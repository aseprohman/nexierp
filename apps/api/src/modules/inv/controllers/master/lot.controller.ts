/**
 * Controller Lot/Serial — daftar/detail/buat manual.
 * GET  /inventory/master/lot        — Page<LotSerialView> (filter produk/status)
 * POST /inventory/master/lot        — buat manual (lotSerialCreateSchema)
 * GET  /inventory/master/lot/:id    — detail (saldo lot dari READMODEL)
 */
import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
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
import { lotSerialCreateSchema, lotSerialViewSchema } from "@nexierp/schemas";

import { mutationCtx } from "@/modules/inv/shared/inv.views";
import { LotService } from "@/modules/inv/services/master/lot.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/master/lot")
export class LotController {
  constructor(private readonly lot: LotService) {}

  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("status", "AKTIF / KEDALUWARSA / HABIS.")
  @ApiFilterQuery("idProduk", "Id produk pemilik lot.")
  @ApiQueryString("search", "Cari kode lot / SKU produk.")
  @ApiZodOk({ data: z.array(lotSerialViewSchema), meta: true, description: "Halaman lot/serial." })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(@Query() query: unknown) {
    return await this.lot.list(query);
  }

  /** Buat lot/serial manual (selain yang mengalir dari penerimaan). */
  @Post()
  @ApiZodBody(lotSerialCreateSchema)
  @ApiZodOk({ data: lotSerialViewSchema, status: 201, description: "Lot dibuat." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Produk tidak ditemukan (INV-018).")
  @ApiProblem409("Kode lot duplikat untuk produk yang sama.")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(lotSerialCreateSchema, body);
    return { data: await this.lot.create(dto, mutationCtx(user, req)) };
  }

  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: lotSerialViewSchema, description: "Detail lot." })
  @ApiAuthProblems()
  @ApiProblem404("Lot tidak ditemukan (INV-018).")
  async get(@Param("id") id: string) {
    return { data: await this.lot.get(id) };
  }
}
