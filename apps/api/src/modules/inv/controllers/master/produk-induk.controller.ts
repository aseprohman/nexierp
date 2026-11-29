/**
 * Controller Produk Induk (pola multi-varian, patch 03).
 *
 * GET    /inventory/master/produk-induk               — Page<ProdukIndukView>
 * POST   /inventory/master/produk-induk               — buat induk
 * GET    /inventory/master/produk-induk/:id           — detail
 * PATCH  /inventory/master/produk-induk/:id           — ubah (409 INV-017)
 * DELETE /inventory/master/produk-induk/:id           — hapus lunak (409 INV-002, D-21)
 * PUT    /inventory/master/produk-induk/:id/atribut   — REPLACE konfigurasi atribut (satu UoW)
 * POST   /inventory/master/produk-induk/:id/varian    — generate varian (409 INV-016)
 */
import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, UseGuards } from "@nestjs/common";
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
  indukAtributReplaceSchema,
  produkIndukCreateSchema,
  produkIndukUpdateSchema,
  produkIndukViewSchema,
  varianGenerateSchema,
} from "@nexierp/schemas";

import { mutationCtx } from "@/modules/inv/shared/inv.views";
import { ProdukIndukService } from "@/modules/inv/services/master/produk-induk.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/master/produk-induk")
export class ProdukIndukController {
  constructor(private readonly induk: ProdukIndukService) {}

  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("search", "Cari kode/nama induk.")
  @ApiZodOk({ data: z.array(produkIndukViewSchema), meta: true, description: "Halaman induk varian." })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(@Query() query: unknown) {
    return await this.induk.list(query);
  }

  @Post()
  @ApiZodBody(produkIndukCreateSchema)
  @ApiZodOk({ data: produkIndukViewSchema, status: 201, description: "Induk dibuat." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem409("Kode induk duplikat.")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(produkIndukCreateSchema, body);
    return { data: await this.induk.create(dto, mutationCtx(user, req)) };
  }

  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: produkIndukViewSchema, description: "Detail induk + varian + atribut." })
  @ApiAuthProblems()
  @ApiProblem404("Induk tidak ditemukan (INV-018).")
  async get(@Param("id") id: string) {
    return { data: await this.induk.get(id) };
  }

  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(produkIndukUpdateSchema)
  @ApiZodOk({ data: produkIndukViewSchema, description: "Induk diubah." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Induk tidak ditemukan (INV-018).")
  @ApiProblem409("Versi bentrok (INV-017).")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(produkIndukUpdateSchema, body);
    return { data: await this.induk.update(id, dto, mutationCtx(user, req)) };
  }

  @Delete(":id")
  @ApiIdParam()
  @ApiZodOk({ data: z.object({ ok: z.literal(true) }), description: "Induk dihapus lunak." })
  @ApiAuthProblems()
  @ApiProblem404("Induk tidak ditemukan (INV-018).")
  @ApiProblem409("Masih punya varian hidup (INV-002, D-21).")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.induk.remove(id, mutationCtx(user, req)) };
  }

  /** REPLACE konfigurasi atribut induk — satu UoW (hapus lunak lama + sisip baru). */
  @Put(":id/atribut")
  @ApiIdParam()
  @ApiZodBody(indukAtributReplaceSchema)
  @ApiZodOk({ data: produkIndukViewSchema, description: "Konfigurasi atribut diganti penuh." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Induk/atribut tidak ditemukan (INV-018).")
  @ApiProblem409("Versi bentrok (INV-017).")
  async replaceAtribut(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(indukAtributReplaceSchema, body);
    return { data: await this.induk.replaceAtribut(id, dto, mutationCtx(user, req)) };
  }

  /** Generate varian — kombinasi wajib lengkap & unik (INV-016). */
  @Post(":id/varian")
  @ApiIdParam()
  @ApiZodBody(varianGenerateSchema)
  @ApiZodOk({
    data: z.object({
      dibuat: z.array(
        z.object({ id: z.number().int(), kodeProduk: z.string(), kunciKombinasi: z.string() }),
      ),
    }),
    status: 201,
    description: "Varian inv_produk dibuat (SKU + kunci kombinasi kanonik).",
  })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Induk/nilai atribut tidak ditemukan (INV-018).")
  @ApiProblem409("Kombinasi tidak lengkap / tidak unik / SKU varian bentrok (INV-016).")
  async generateVarian(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(varianGenerateSchema, body);
    return { data: await this.induk.generateVarian(id, dto, mutationCtx(user, req)) };
  }
}
